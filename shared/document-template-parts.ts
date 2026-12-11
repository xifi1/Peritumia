import type { WorkflowField, WorkflowSection } from "./workflows";

export function documentField(
  id: string,
  label: string,
  placeholder: string,
  options: Pick<WorkflowField, "required" | "multiline"> = {},
): WorkflowField {
  return {
    id,
    label,
    placeholder,
    required: true,
    multiline: true,
    ...options,
  };
}

export function documentSection(
  title: string,
  body: string,
  instruction: string,
): WorkflowSection {
  return { title, body, instruction };
}
