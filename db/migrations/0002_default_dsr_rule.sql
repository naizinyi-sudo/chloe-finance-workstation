-- Starting DSR rule set. Every value is editable in the app under "DSR rules".
-- rules JSON keys: rental_income_recognition_pct, business_income_recognition_pct, include_new_instalment, min_disposable_income
INSERT INTO dsr_rule_sets (id, name, bank_name, income_basis, thresholds, credit_card_pct_of_balance,
                           variable_income_recognition_pct, rules, is_default)
VALUES (
  'default-dsr',
  'Starting default (please edit)',
  NULL,
  'net',
  '[{"max_income":3000,"limit_pct":60},{"max_income":null,"limit_pct":70}]',
  5,
  100,
  '{"rental_income_recognition_pct":100,"business_income_recognition_pct":100,"include_new_instalment":true,"min_disposable_income":null}',
  1
);
