import * as fs from 'fs';
import * as path from 'path';

import { ToolConfig, DataConfig } from './models/ToolConfig';

export class InputValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'InputValidationError';
        Object.setPrototypeOf(this, InputValidationError.prototype);
    }
}

const getDataConfigMap = (toolConfig: ToolConfig): {[name: string]: DataConfig} => {
    const dataSpec = toolConfig.data;

    if (!dataSpec) {
        return {};
    }

    if (Array.isArray(dataSpec)) {
        return dataSpec.reduce((acc, name) => {
            acc[name] = {};
            return acc;
        }, {} as {[name: string]: DataConfig});
    }

    return dataSpec;
};

const listAllowed = (names: string[]): string => {
    return names.length > 0 ? names.join(', ') : '(none)';
};

const mapDataInput = (name: string, value: any, inDir: string): string => {
    if (typeof value !== 'string') {
        throw new InputValidationError(`Invalid data input '${name}': expected a file path string or '/in/...' reference.`);
    }

    if (value.startsWith('/in/')) {
        return value;
    }

    if (!fs.existsSync(value) || !fs.statSync(value).isFile()) {
        throw new InputValidationError(`Invalid data input '${name}': path '${value}' does not exist or is not a file.`);
    }

    const extension = path.extname(value);
    const targetName = `${name}${extension}`;
    const targetPath = path.join(inDir, targetName);

    fs.copyFileSync(value, targetPath);
    return `/in/${targetName}`;
};

export const buildInputFile = (args: any, inDir: string, toolConfig: ToolConfig): string => {
    const parameters: {[name: string]: any} = {};
    const data: {[name: string]: string} = {};

    const parameterConfig = toolConfig.parameters || {};
    const dataConfig = getDataConfigMap(toolConfig);

    const allowedParameterNames = Object.keys(parameterConfig);
    const allowedDataNames = Object.keys(dataConfig);

    const inputArgs = args || {};
    Object.entries(inputArgs).forEach(([name, value]) => {
        if (Object.prototype.hasOwnProperty.call(parameterConfig, name)) {
            parameters[name] = value;
            return;
        }

        if (Object.prototype.hasOwnProperty.call(dataConfig, name)) {
            data[name] = mapDataInput(name, value, inDir);
            return;
        }

        throw new InputValidationError(
            `Invalid input key '${name}'. Allowed parameters: ${listAllowed(allowedParameterNames)}. Allowed data: ${listAllowed(allowedDataNames)}.`
        );
    });

    Object.entries(parameterConfig).forEach(([name, config]) => {
        const hasValue = Object.prototype.hasOwnProperty.call(parameters, name);
        const hasDefault = config.default !== undefined;
        const optional = config.optional === true;

        if (!hasValue && !hasDefault && !optional) {
            throw new InputValidationError(`Missing required parameter '${name}'.`);
        }
    });

    Object.entries(dataConfig).forEach(([name, config]) => {
        const hasValue = Object.prototype.hasOwnProperty.call(data, name);
        const optional = config.optional === true;

        if (!hasValue && !optional) {
            throw new InputValidationError(`Missing required data input '${name}'.`);
        }
    });

    const input: {[name: string]: {parameters: {[name: string]: any}; data: {[name: string]: string}}} = {};
    input[toolConfig.name] = { parameters, data };

    const inputPath = `${inDir}/input.json`;
    fs.writeFileSync(inputPath, JSON.stringify(input, null, 4));

    return inputPath;
};
