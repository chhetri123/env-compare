import fs from "fs";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import yaml from "js-yaml";
import { parseEnvFile, extractKeyValues } from "./parser.js";
import {
  KeyValueMap,
  ValidationResult,
  TypeValidationError,
} from "../types/index.js";

/**
 * JSON Schema interface
 */
interface JsonSchema {
  required?: string[];
  properties?: Record<string, SchemaProperty>;
  [key: string]: unknown;
}

interface SchemaProperty {
  type?: string;
  pattern?: string;
  [key: string]: unknown;
}

/**
 * Load schema from JSON or YAML file
 * @param schemaPath - Path to schema file
 * @returns Schema object
 */
export function loadSchema(schemaPath: string): JsonSchema {
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found: ${schemaPath}`);
  }

  const content = fs.readFileSync(schemaPath, "utf-8");
  const ext = schemaPath.toLowerCase();

  if (ext.endsWith(".yaml") || ext.endsWith(".yml")) {
    return yaml.load(content) as JsonSchema;
  } else if (ext.endsWith(".json")) {
    return JSON.parse(content) as JsonSchema;
  } else {
    throw new Error("Schema must be .json, .yaml, or .yml file");
  }
}

/**
 * Validate env file against schema
 * @param envFilePath - Path to .env file
 * @param schema - Schema object
 * @returns Validation results
 */
export function validateEnvFile(
  envFilePath: string,
  schema: JsonSchema
): ValidationResult {
  const parsed = parseEnvFile(envFilePath);
  const keyValues = extractKeyValues(parsed);

  // Use require for CommonJS modules to avoid type issues
  const AjvConstructor = Ajv as unknown as new (options?: {
    allErrors?: boolean;
  }) => {
    compile: (schema: unknown) => {
      (data: unknown): boolean;
      errors?: Array<{ instancePath?: string; message?: string }> | null;
    };
  };

  const ajv = new AjvConstructor({ allErrors: true });
  
  // Call addFormats as a function
  const addFormatsFunc = addFormats as unknown as (instance: unknown) => void;
  addFormatsFunc(ajv);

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
 * @param keyValues - Current key-value pairs
 * @param schema - Schema object
 * @returns Missing required keys
 */
export function checkRequiredKeys(
  keyValues: KeyValueMap,
  schema: JsonSchema
): string[] {
  if (!schema.required || !Array.isArray(schema.required)) {
    return [];
  }

  return schema.required.filter((key: string) => !(key in keyValues));
}

/**
 * Validate value types
 * @param keyValues - Current key-value pairs
 * @param schema - Schema object
 * @returns Type validation errors
 */
export function validateTypes(
  keyValues: KeyValueMap,
  schema: JsonSchema
): TypeValidationError[] {
  const errors: TypeValidationError[] = [];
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
    } else if (prop.pattern && typeof prop.pattern === "string") {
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
