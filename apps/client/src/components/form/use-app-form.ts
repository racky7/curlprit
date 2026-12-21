import { createFormHook, revalidateLogic } from '@tanstack/react-form'

import { fieldContext, formContext } from './form-context'
import { PasswordField } from './password-field'
import { SegmentedField } from './segmented-field'
import { SelectField } from './select-field'
import { StepSliderField } from './step-slider-field'
import { SwitchField } from './switch-field'
import { TextField } from './text-field'
import { TextareaField } from './textarea-field'

/** Validate on submit; revalidate on change after the first submission attempt. */
export const formValidationLogic = revalidateLogic({
  mode: 'submit',
  modeAfterSubmission: 'change',
})

export const { useAppForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
    PasswordField,
    SegmentedField,
    SelectField,
    StepSliderField,
    SwitchField,
    TextareaField,
  },
  formComponents: {},
})
