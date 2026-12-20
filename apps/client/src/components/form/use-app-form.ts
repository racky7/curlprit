import { createFormHook, revalidateLogic } from '@tanstack/react-form'

import { fieldContext, formContext } from './form-context'
import { PasswordField } from './password-field'
import { TextField } from './text-field'

/** Validate on submit; revalidate on change after the first submission attempt. */
export const formValidationLogic = revalidateLogic({
  mode: 'submit',
  modeAfterSubmission: 'change',
})

export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
    PasswordField,
  },
  formComponents: {},
})
