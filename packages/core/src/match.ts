/**
 * Exact match, or a glob where `*` spans any characters and `?` spans one.
 * Patterns come from the signed mandate. Tool names are matched against them,
 * so the attacker controls the input string, not the expression.
 */
export function matchPattern(pattern: string, value: string): boolean {
  if (pattern === value) return true;
  let expression = "^";
  for (const character of pattern) {
    if (character === "*") expression += ".*";
    else if (character === "?") expression += ".";
    else expression += character.replace(/[.+^${}()|[\]\\]/u, "\\$&");
  }
  expression += "$";
  return new RegExp(expression, "u").test(value);
}

export function toolInScope(allowedTools: readonly string[], tool: string): boolean {
  if (!tool || tool.length > 200) return false;
  return allowedTools.some((pattern) => pattern.length > 0 && pattern.length <= 200 && matchPattern(pattern, tool));
}

/**
 * An empty allow-list, or a list containing `*`, permits any counterparty.
 * A non-empty list requires a match. Blank counterparties never match a restricted list.
 */
export function counterpartyAllowed(allowed: readonly string[], counterparty: string): boolean {
  if (allowed.length === 0 || allowed.includes("*")) return true;
  if (!counterparty || counterparty.length > 200) return false;
  return allowed.some((pattern) => pattern.length > 0 && pattern.length <= 200 && matchPattern(pattern, counterparty));
}
