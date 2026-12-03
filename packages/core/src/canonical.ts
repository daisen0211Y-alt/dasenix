export class CanonicalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanonicalError";
  }
}

/**
 * RFC 8785 (JCS) canonical JSON.
 *
 * Object keys are sorted by UTF-16 code unit and written directly into the
 * output. They are not reinserted into a JavaScript object, because
 * `JSON.stringify` would then enumerate integer-index keys in numeric order
 * instead of UTF-16 order.
 *
 * The input must already be JSON data. `undefined`, `bigint`, `symbol`,
 * functions, non-finite numbers, lone UTF-16 surrogates, and non-plain
 * objects are rejected. `toJSON` is not called. Duplicate keys cannot occur
 * on a JavaScript object; {@link parseStrictJson} rejects them in JSON text.
 */
export function canonicalize(value: unknown): string {
  return serialize(value);
}

/**
 * Parse JSON text and reject duplicate object keys and lone UTF-16
 * surrogates. `JSON.parse` keeps the last duplicate and cannot report it.
 */
export function parseStrictJson(text: string): unknown {
  const parser = new StrictJsonParser(text);
  const value = parser.parseValue();
  parser.skipWhitespace();
  if (!parser.done()) {
    throw new CanonicalError("JSON text has trailing data.");
  }
  return value;
}

function serialize(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) {
        throw new CanonicalError("Non-finite numbers cannot be signed.");
      }
      return JSON.stringify(value);
    case "string":
      assertWellFormedUnicode(value);
      return JSON.stringify(value);
    case "undefined":
      throw new CanonicalError("undefined is not JSON.");
    case "bigint":
      throw new CanonicalError("bigint is not JSON.");
    case "symbol":
      throw new CanonicalError("symbol is not JSON.");
    case "function":
      throw new CanonicalError("function is not JSON.");
    case "object":
      break;
    default:
      throw new CanonicalError(`Cannot canonicalize ${typeof value}.`);
  }

  if (Array.isArray(value)) {
    let out = "[";
    for (let index = 0; index < value.length; index += 1) {
      if (index > 0) out += ",";
      if (!Object.hasOwn(value, index)) {
        throw new CanonicalError("undefined is not JSON.");
      }
      out += serialize(value[index]);
    }
    return `${out}]`;
  }

  if (!isPlainObject(value)) {
    throw new CanonicalError("Only plain JSON objects can be canonicalized.");
  }

  const keys = Object.keys(value).sort(compareUtf16);
  let out = "{";
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (key === undefined) continue;
    const child = value[key];
    if (child === undefined) throw new CanonicalError("undefined is not JSON.");
    if (index > 0) out += ",";
    assertWellFormedUnicode(key);
    out += JSON.stringify(key);
    out += ":";
    out += serialize(child);
  }
  return `${out}}`;
}

/** Unsigned UTF-16 code unit order, as required by RFC 8785. */
function compareUtf16(left: string, right: string): number {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = left.charCodeAt(index) - right.charCodeAt(index);
    if (delta !== 0) return delta;
  }
  return left.length - right.length;
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function assertWellFormedUnicode(value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1;
        continue;
      }
      throw new CanonicalError("Lone UTF-16 surrogate.");
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      throw new CanonicalError("Lone UTF-16 surrogate.");
    }
  }
}

class StrictJsonParser {
  private index = 0;

  constructor(private readonly text: string) {}

  done(): boolean {
    return this.index >= this.text.length;
  }

  parseValue(): unknown {
    this.skipWhitespace();
    const character = this.peek();
    if (character === "{") return this.parseObject();
    if (character === "[") return this.parseArray();
    if (character === '"') return this.parseString();
    if (character === "t") return this.parseLiteral("true", true);
    if (character === "f") return this.parseLiteral("false", false);
    if (character === "n") return this.parseLiteral("null", null);
    if (character === "-" || (character >= "0" && character <= "9")) return this.parseNumber();
    throw new CanonicalError("Invalid JSON value.");
  }

  skipWhitespace(): void {
    while (this.index < this.text.length) {
      const character = this.text[this.index];
      if (character !== " " && character !== "\n" && character !== "\r" && character !== "\t") return;
      this.index += 1;
    }
  }

  private parseObject(): Record<string, unknown> {
    this.expect("{");
    const object: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    this.skipWhitespace();
    if (this.peek() === "}") {
      this.index += 1;
      return object;
    }
    for (;;) {
      this.skipWhitespace();
      if (this.peek() !== '"') throw new CanonicalError("JSON object key must be a string.");
      const key = this.parseString();
      if (Object.hasOwn(object, key)) throw new CanonicalError(`Duplicate JSON key: ${key}`);
      this.skipWhitespace();
      this.expect(":");
      object[key] = this.parseValue();
      this.skipWhitespace();
      const delimiter = this.peek();
      if (delimiter === ",") {
        this.index += 1;
        continue;
      }
      if (delimiter === "}") {
        this.index += 1;
        return object;
      }
      throw new CanonicalError("Unterminated JSON object.");
    }
  }

  private parseArray(): unknown[] {
    this.expect("[");
    const items: unknown[] = [];
    this.skipWhitespace();
    if (this.peek() === "]") {
      this.index += 1;
      return items;
    }
    for (;;) {
      items.push(this.parseValue());
      this.skipWhitespace();
      const delimiter = this.peek();
      if (delimiter === ",") {
        this.index += 1;
        continue;
      }
      if (delimiter === "]") {
        this.index += 1;
        return items;
      }
      throw new CanonicalError("Unterminated JSON array.");
    }
  }

  private parseString(): string {
    this.expect('"');
    let out = "";
    while (this.index < this.text.length) {
      const character = this.text[this.index] ?? "";
      this.index += 1;
      if (character === '"') {
        assertWellFormedUnicode(out);
        return out;
      }
      if (character === "\\") {
        out += this.parseEscape();
        continue;
      }
      if (character < " ") throw new CanonicalError("Unescaped control character in JSON string.");
      out += character;
    }
    throw new CanonicalError("Unterminated JSON string.");
  }

  private parseEscape(): string {
    const character = this.text[this.index] ?? "";
    this.index += 1;
    if (character === '"' || character === "\\" || character === "/") return character;
    if (character === "b") return "\b";
    if (character === "f") return "\f";
    if (character === "n") return "\n";
    if (character === "r") return "\r";
    if (character === "t") return "\t";
    if (character === "u") return this.parseUnicodeEscape();
    throw new CanonicalError("Invalid JSON string escape.");
  }

  private parseUnicodeEscape(): string {
    const hex = this.text.slice(this.index, this.index + 4);
    if (!/^[0-9a-fA-F]{4}$/u.test(hex)) throw new CanonicalError("Invalid JSON unicode escape.");
    this.index += 4;
    const code = Number.parseInt(hex, 16);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (this.text[this.index] !== "\\" || this.text[this.index + 1] !== "u") {
        throw new CanonicalError("Lone UTF-16 surrogate.");
      }
      const nextHex = this.text.slice(this.index + 2, this.index + 6);
      if (!/^[0-9a-fA-F]{4}$/u.test(nextHex)) throw new CanonicalError("Lone UTF-16 surrogate.");
      const next = Number.parseInt(nextHex, 16);
      if (next < 0xdc00 || next > 0xdfff) throw new CanonicalError("Lone UTF-16 surrogate.");
      this.index += 6;
      return String.fromCharCode(code, next);
    }
    if (code >= 0xdc00 && code <= 0xdfff) throw new CanonicalError("Lone UTF-16 surrogate.");
    return String.fromCharCode(code);
  }

  private parseNumber(): number {
    const start = this.index;
    if (this.peek() === "-") this.index += 1;
    if (this.peek() === "0") {
      this.index += 1;
    } else if (this.peek() >= "1" && this.peek() <= "9") {
      while (this.peek() >= "0" && this.peek() <= "9") this.index += 1;
    } else {
      throw new CanonicalError("Invalid JSON number.");
    }
    if (this.peek() === ".") {
      this.index += 1;
      if (this.peek() < "0" || this.peek() > "9") throw new CanonicalError("Invalid JSON number.");
      while (this.peek() >= "0" && this.peek() <= "9") this.index += 1;
    }
    if (this.peek() === "e" || this.peek() === "E") {
      this.index += 1;
      if (this.peek() === "+" || this.peek() === "-") this.index += 1;
      if (this.peek() < "0" || this.peek() > "9") throw new CanonicalError("Invalid JSON number.");
      while (this.peek() >= "0" && this.peek() <= "9") this.index += 1;
    }
    const token = this.text.slice(start, this.index);
    const value = JSON.parse(token) as number;
    if (!Number.isFinite(value)) throw new CanonicalError("Non-finite numbers cannot be signed.");
    return value;
  }

  private parseLiteral(literal: string, value: unknown): unknown {
    if (this.text.slice(this.index, this.index + literal.length) !== literal) {
      throw new CanonicalError("Invalid JSON literal.");
    }
    this.index += literal.length;
    return value;
  }

  private expect(character: string): void {
    if (this.text[this.index] !== character) throw new CanonicalError(`Expected ${character}.`);
    this.index += 1;
  }

  private peek(): string {
    return this.text[this.index] ?? "";
  }
}
