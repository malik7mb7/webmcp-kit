// Types for webmcp-kit.

export type Kind = "search" | "contact" | "booking" | "custom";
export type Mode = "declarative" | "imperative";

export const VERSION: string;
export const LIMITS: Readonly<{ name: number; description: number; paramDescription: number; value: number }>;
export const KINDS: Readonly<Record<Kind, { name: string; description: string }>>;
export const RESULTS: Readonly<{ searched: string; submitted: string; handled: string; invalid: string; rejected: string; cancelled: string; aborted: string }>;

export interface JsonSchema {
  type?: string;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
  anyOf?: { const: string; title: string }[];
  additionalProperties?: boolean;
  description?: string;
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  uniqueItems?: boolean;
}

export interface FormPlan {
  inputSchema: JsonSchema & { type: "object"; properties: Record<string, JsonSchema> };
  fields: Map<string, { name: string; type: string; els: Element[]; multiline?: boolean }>;
  excluded: { name: string; reason: string; explicit: boolean; auto?: boolean; el: Element }[];
}

export type ConfirmRows = [label: string, value: string][];

export interface ExposeOptions {
  kind?: Kind;
  name?: string;
  description?: string;
  mode?: Mode;
  /** Language of the built-in confirmation dialog: "en" or "ar". Default: the page language. */
  lang?: string;
  /** Replace the built-in dialog. Must resolve to true only when the user agreed. */
  confirm?: (rows: ConfirmRows, options: { signal?: AbortSignal }) => Promise<boolean>;
  /** Allow a form whose action (or a button formaction) is on another site. Default false. There is no attribute for this. */
  allowCrossOrigin?: boolean;
  doc?: Document;
}

export type ExposeResult =
  | { ok: true; name: string; mode: Mode; readOnly: boolean; tool?: object; remove(): void }
  | { ok: false; reason: string };

export interface FormConfig {
  selector: string;
  kind: Kind;
  name?: string;
  description?: string;
  mode?: Mode;
}

export interface AutoExposeOptions {
  forms?: FormConfig[];
  mode?: Mode;
  lang?: string;
  /** Log refused forms with console.warn. Default true. */
  log?: boolean;
  /** Also expose forms marked with data-webmcp. Default true. */
  marked?: boolean;
}

export function cleanText(value: unknown, max?: number): string;
export function cleanInput(value: unknown, options?: { multiline?: boolean; max?: number }): string;
export function isValidToolName(name: unknown): boolean;
export function getModelContext(doc?: Document): unknown;
export function checkFormSafety(form: Element | null, doc?: Document, options?: { allowCrossOrigin?: boolean }): string | null;
export function fieldDescription(el: Element): string;
export function planForm(form: HTMLFormElement): FormPlan;
export function validateInput(plan: FormPlan, input: unknown): Record<string, string | number | boolean | string[]>;
export function fillForm(plan: FormPlan, values: Record<string, unknown>): void;
/** The current value of every planned field, in the shapes fillForm() takes. */
export function readForm(plan: FormPlan): Record<string, string | boolean | string[]>;
export function confirmWithUser(options?: { doc?: Document; rows?: ConfirmRows; lang?: string; signal?: AbortSignal }): Promise<boolean>;
export function exposeForm(form: HTMLFormElement, options?: ExposeOptions): Promise<ExposeResult>;
export function autoExpose(
  root?: Document | Element,
  options?: AutoExposeOptions,
): Promise<({ form: HTMLFormElement | null } & ExposeResult)[]>;

/** Settings read by the classic script (dist/webmcp-kit.js) when it loads. Set it before the script. */
export interface WebMCPKitConfig extends AutoExposeOptions {
  /** Set to false to stop the classic script from running autoExpose() on load. */
  auto?: boolean;
}

declare global {
  interface Window {
    WebMCPKit?: typeof import("./webmcp-kit.js");
    WebMCPKitConfig?: WebMCPKitConfig;
  }
}
