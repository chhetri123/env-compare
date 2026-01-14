import fs from "fs";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import yaml from "js-yaml";
import { parseEnvFile, extractKeyValues } from "./parser.js";

/**
 * Load schema from JSON or YAML file
 * @param {string} schemaPath - Path to schema file
 * @returns {Object} Schema object
 */
export function loadSchema(schemaPath) {
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found: ${schemaPath}`);
  }

  const content = fs.readFileSync(schemaPath, "utf-8");
  const ext = schemaPath.toLowerCase();

  if (ext.endsWith(".yaml") || ext.endsWith(".yml")) {
    return yaml.load(content);
  } else if (ext.endsWith(".json")) {
    return JSON.parse(content);
  } else {
    throw new Error("Schema must be .json, .yaml, or .yml file");
  }
}

/**
 * Validate env file against schema
 * @param {string} envFilePath - Path to .env file
 * @param {Object} schema - Schema object
 * @returns {Object} Validation results
 */
export function validateEnvFile(envFilePath, schema) {
  const parsed = parseEnvFile(envFilePath);
  const keyValues = extractKeyValues(parsed);

  const ajv = new Ajv({ allErrors: true });
  addFormats(ajv);

  const validate = ajv.compile(schema);
  const valid = validate(keyValues);

  return {
    valid,
    errors: validate.errors || [],
    keyValues,
  };
}

/**
 * Check for required keys
 * @param {Object} keyValues - Current key-value pairs
 * @param {Object} schema - Schema object
 * @returns {Array} Missing required keys
 */
export function checkRequiredKeys(keyValues, schema) {
  if (!schema.required || !Array.isArray(schema.required)) {
    return [];
  }

  return schema.required.filter((key) => !(key in keyValues));
}

/**
 * Validate value types
 * @param {Object} keyValues - Current key-value pairs
 * @param {Object} schema - Schema object
 * @returns {Array} Type validation errors
 */
export function validateTypes(keyValues, schema) {
  const errors = [];
  const properties = schema.properties || {};

  for (const [key, value] of Object.entries(keyValues)) {
    const prop = properties[key];
    if (!prop) continue;

    if (prop.type === "number") {
      if (isNaN(Number(value))) {
        errors.push({ key, expected: "number", actual: typeof value });
      }
    } else if (prop.type === "boolean") {
      if (value !== "true" && value !== "false") {
        errors.push({ key, expected: "boolean", actual: value });
      }
    } else if (prop.pattern) {
      const regex = new RegExp(prop.pattern);
      if (!regex.test(value)) {
        errors.push({
          key,
          expected: `pattern ${prop.pattern}`,
          actual: value,
        });
      }
    }
  }

  return errors;
}
