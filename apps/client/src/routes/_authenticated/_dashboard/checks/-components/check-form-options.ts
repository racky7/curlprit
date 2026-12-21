import { formOptions } from '@tanstack/react-form'

import { formValidationLogic } from '@/components/form'

import { checkFormDefaults, validateCheckForm } from './check-form-values'

/** Shared by the form and its sections, which take their types from here. */
export const checkFormOptions = formOptions({
  defaultValues: checkFormDefaults,
  validationLogic: formValidationLogic,
  validators: { onDynamic: ({ value }) => validateCheckForm(value) },
})
