import { FieldErrorText, withForm } from '@/components/form'

import { checkFormOptions } from './check-form-options'
import type { AssertionValues } from './check-form-values'
import { FormSection } from './form-section'
import { CELL_CLASS, Row, RowList } from './row-list'

const SOURCES = [
  { value: 'status', label: 'Status code' },
  { value: 'json', label: 'JSON body' },
]

const OPERATORS = {
  status: [
    { value: 'equals', label: 'is' },
    { value: 'not_equals', label: 'is not' },
  ],
  json: [
    { value: 'equals', label: 'is' },
    { value: 'contains', label: 'contains' },
    { value: 'matches', label: 'matches regex' },
  ],
}

const NEW_ASSERTION: AssertionValues = {
  source: 'status',
  operator: 'equals',
  path: '',
  value: '200',
}

const SELECT_CLASS = `${CELL_CLASS} font-sans`

export const AssertionRows = withForm({
  ...checkFormOptions,
  render: function AssertionRows({ form }) {
    return (
      <form.AppField name="assertions" mode="array">
        {(assertions) => (
          <FormSection
            title="Assertions"
            description="What the response must match. With none, any 2xx status passes."
            add={{ label: 'Add assertion', onClick: () => assertions.pushValue(NEW_ASSERTION) }}
          >
            {assertions.state.value.length > 0 && (
              <RowList>
                {assertions.state.value.map((_, index) => (
                  // An array field re-renders only when its length changes, so rows subscribe.
                  <form.Subscribe
                    key={index}
                    selector={({ values }) => values.assertions[index]?.source}
                  >
                    {(source) =>
                      source && (
                        <Row
                          className={
                            source === 'json'
                              ? 'sm:grid-cols-[8rem_1fr_8.5rem_1fr]'
                              : 'sm:grid-cols-[8rem_8.5rem_1fr]'
                          }
                          removeLabel={`Remove assertion ${index + 1}`}
                          onRemove={() => assertions.removeValue(index)}
                        >
                          <form.AppField
                            name={`assertions[${index}].source`}
                            listeners={{
                              // The other source has its own operators and kind of value.
                              onChange: ({ value }) => {
                                form.setFieldValue(`assertions[${index}].operator`, 'equals')
                                form.setFieldValue(`assertions[${index}].path`, '')
                                form.setFieldValue(
                                  `assertions[${index}].value`,
                                  value === 'status' ? NEW_ASSERTION.value : '',
                                )
                              },
                            }}
                          >
                            {(field) => (
                              <field.SelectField
                                label={`Assertion ${index + 1} source`}
                                labelHidden
                                options={SOURCES}
                                className={SELECT_CLASS}
                              />
                            )}
                          </form.AppField>
                          {source === 'json' && (
                            <form.AppField name={`assertions[${index}].path`}>
                              {(field) => (
                                <field.TextField
                                  label={`Assertion ${index + 1} JSON path`}
                                  labelHidden
                                  placeholder="$.data.id"
                                  autoComplete="off"
                                  className={CELL_CLASS}
                                />
                              )}
                            </form.AppField>
                          )}
                          <form.AppField name={`assertions[${index}].operator`}>
                            {(field) => (
                              <field.SelectField
                                label={`Assertion ${index + 1} operator`}
                                labelHidden
                                options={OPERATORS[source]}
                                className={SELECT_CLASS}
                              />
                            )}
                          </form.AppField>
                          <form.AppField name={`assertions[${index}].value`}>
                            {(field) => (
                              <field.TextField
                                label={`Assertion ${index + 1} value`}
                                labelHidden
                                placeholder={source === 'json' ? 'Value' : '200'}
                                autoComplete="off"
                                inputMode={source === 'json' ? undefined : 'numeric'}
                                className={CELL_CLASS}
                              />
                            )}
                          </form.AppField>
                        </Row>
                      )
                    }
                  </form.Subscribe>
                ))}
              </RowList>
            )}
            <FieldErrorText />
            <form.Subscribe
              selector={({ values }) =>
                values.assertions.some(
                  ({ source, operator }) => source === 'json' && operator === 'equals',
                )
              }
            >
              {(comparesJson) =>
                comparesJson && (
                  <p className="text-muted-foreground">
                    <code>42</code> matches a number. Write <code>&quot;42&quot;</code> to match
                    text.
                  </p>
                )
              }
            </form.Subscribe>
          </FormSection>
        )}
      </form.AppField>
    )
  },
})
