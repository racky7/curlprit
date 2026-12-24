import { withForm } from '@/components/form'

import { checkFormOptions } from './check-form-options'
import { FormSection } from './form-section'
import { CELL_CLASS, Row, RowList } from './row-list'

export const HeaderRows = withForm({
  ...checkFormOptions,
  render: function HeaderRows({ form }) {
    return (
      <form.AppField name="config.headers" mode="array">
        {(headers) => (
          <FormSection
            title="Request headers"
            add={{
              label: 'Add header',
              onClick: () => headers.pushValue({ name: '', value: '' }),
            }}
          >
            {headers.state.value.length > 0 && (
              <RowList>
                {headers.state.value.map((header, index) => (
                  <Row
                    key={index}
                    className="sm:grid-cols-[2fr_3fr]"
                    removeLabel={`Remove header ${index + 1}`}
                    onRemove={() => headers.removeValue(index)}
                  >
                    <form.AppField name={`config.headers[${index}].name`}>
                      {(field) => (
                        <field.TextField
                          label={`Header ${index + 1} name`}
                          labelHidden
                          placeholder="Name"
                          autoComplete="off"
                          // New rows only: a saved header always has a name.
                          autoFocus={header.name === ''}
                          className={CELL_CLASS}
                        />
                      )}
                    </form.AppField>
                    <form.AppField name={`config.headers[${index}].value`}>
                      {(field) => (
                        <field.TextField
                          label={`Header ${index + 1} value`}
                          labelHidden
                          placeholder="Value"
                          autoComplete="off"
                          className={CELL_CLASS}
                        />
                      )}
                    </form.AppField>
                  </Row>
                ))}
              </RowList>
            )}
          </FormSection>
        )}
      </form.AppField>
    )
  },
})
