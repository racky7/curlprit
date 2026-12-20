# 0002: TanStack Form with Zod for client forms

- Status: accepted
- Date: 2026-12-21

## Context

The client's forms range from sign-in to the check editor, which holds the method, URL,
headers and assertions as lists of rows, plus intervals and timeouts. Forms need typed values,
per-field validation, and a place for the error a failed submit returns. The server and worker
already validate with Zod 4, and the author's other React clients use TanStack Form.

## Decision

- **TanStack Form** (`@tanstack/react-form`), set up with `createFormHook` in
  `apps/client/src/components/form/`. `useAppForm` registers reusable field components
  (`TextField`, `PasswordField`), so a form writes
  `<form.AppField name="email">{(field) => <field.TextField label="Email" />}</form.AppField>`.
- **Zod schemas** validate through `validators: { onDynamic: schema }` (Standard Schema; no
  resolver package).
- **Timing:** `formValidationLogic` validates on submit, then revalidates on every change once
  a submit has been tried, so errors don't show while someone is still typing.
- **Submit errors** (e.g. wrong password) are set with
  `formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })` and read with
  `submitErrorMessage`.
- **Field UI** uses shadcn's `Field`, `FieldLabel`, `FieldError` and `FieldGroup` (Base UI
  style). `FieldErrorText` shows a field's first error once it has been touched.

React Hook Form was the alternative: more mature, with more examples, and shadcn's own form
examples use it. It loses on type-safe field paths for nested and array fields, on matching
our other clients, and on fitting the TanStack Router and Query setup (ADR 0001).

## Consequences

- New field types (select, number, textarea, header rows) go into `components/form/` and are
  registered in `useAppForm`.
- Forms set `noValidate` and leave validation to the schema, so messages stay consistent.
- Client schemas can later move to a shared package with the server's, if that package is
  added.
