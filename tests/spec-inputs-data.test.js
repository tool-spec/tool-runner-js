const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { buildInputFile, InputValidationError } = require('../lib/parameter');
const { runTool, buildContainerOptions } = require('../lib/run');

const makeTmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tool-runner-js-test-'));

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'));

const testParametersOnly = () => {
    const baseDir = makeTmpDir();
    const inDir = path.join(baseDir, 'in');
    fs.mkdirSync(inDir);

    const tool = {
        name: 'demo',
        image: 'demo:latest',
        title: 'demo',
        description: 'demo',
        parameters: { alpha: { type: 'integer' } }
    };

    const file = buildInputFile({ alpha: 42 }, inDir, tool);
    const payload = readJson(file);

    assert.strictEqual(path.basename(file), 'input.json');
    assert.deepStrictEqual(payload, { demo: { parameters: { alpha: 42 }, data: {} } });
};

const testDataList = () => {
    const baseDir = makeTmpDir();
    const inDir = path.join(baseDir, 'in');
    fs.mkdirSync(inDir);

    const sourcePath = path.join(baseDir, 'matrix.csv');
    fs.writeFileSync(sourcePath, 'a,b\n1,2\n');

    const tool = {
        name: 'demo',
        image: 'demo:latest',
        title: 'demo',
        description: 'demo',
        parameters: {},
        data: ['matrix']
    };

    const file = buildInputFile({ matrix: sourcePath }, inDir, tool);
    const payload = readJson(file);

    assert.strictEqual(payload.demo.data.matrix, '/in/matrix.csv');
    assert.ok(fs.existsSync(path.join(inDir, 'matrix.csv')));
};

const testDataObjectValidation = () => {
    const baseDir = makeTmpDir();
    const inDir = path.join(baseDir, 'in');
    fs.mkdirSync(inDir);

    const reqPath = path.join(baseDir, 'required.txt');
    fs.writeFileSync(reqPath, 'value');

    const tool = {
        name: 'demo',
        image: 'demo:latest',
        title: 'demo',
        description: 'demo',
        parameters: {},
        data: {
            required_input: { extension: '.txt' },
            optional_input: { extension: '.txt', optional: true }
        }
    };

    const file = buildInputFile({ required_input: reqPath }, inDir, tool);
    const payload = readJson(file);
    assert.strictEqual(payload.demo.data.required_input, '/in/required_input.txt');
    assert.strictEqual(payload.demo.data.optional_input, undefined);

    assert.throws(
        () => buildInputFile({}, inDir, tool),
        (error) => error instanceof InputValidationError && error.message.includes("Missing required data input 'required_input'")
    );
};

const testUnknownKeyValidation = () => {
    const baseDir = makeTmpDir();
    const inDir = path.join(baseDir, 'in');
    fs.mkdirSync(inDir);

    const tool = {
        name: 'demo',
        image: 'demo:latest',
        title: 'demo',
        description: 'demo',
        parameters: { alpha: { type: 'integer' } },
        data: ['file_input']
    };

    assert.throws(
        () => buildInputFile({ does_not_exist: true }, inDir, tool),
        (error) => error instanceof InputValidationError && error.message.includes("Invalid input key 'does_not_exist'")
    );
};

const testContainerEnv = () => {
    const tool = {
        name: 'demo',
        image: 'demo:latest',
        title: 'demo',
        description: 'demo',
        parameters: {}
    };

    const opts = buildContainerOptions(tool, '/tmp/in', '/tmp/out');
    assert.ok(opts.Env.includes('PARAM_FILE=/in/input.json'));
    assert.ok(opts.Env.includes('RUN_TOOL=demo'));
};

const testRunToolRejectsBeforeContainer = async () => {
    const baseDir = makeTmpDir();
    const tool = {
        name: 'demo',
        image: 'demo:latest',
        title: 'demo',
        description: 'demo',
        parameters: {},
        data: ['required_input']
    };

    let failed = false;
    try {
        await runTool(tool, { mountPath: baseDir }, {});
    } catch (error) {
        failed = true;
        assert.ok(error instanceof InputValidationError);
        assert.ok(error.message.includes("Missing required data input 'required_input'"));
    }

    assert.ok(failed, 'runTool should reject when required data is missing');
};

const run = async () => {
    testParametersOnly();
    testDataList();
    testDataObjectValidation();
    testUnknownKeyValidation();
    testContainerEnv();
    await testRunToolRejectsBeforeContainer();
    console.log('spec-inputs-data tests passed');
};

run().catch((error) => {
    console.error(error);
    process.exit(1);
});
