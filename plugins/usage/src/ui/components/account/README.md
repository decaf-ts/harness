# account

`DcfHarnessUsageAccountComponent` (`ngx-decaf-harness-usage-account`): the Account group of the session info box, from
`GET /usage/accounts/<provider>` of the conversation, never with `refresh`. Plan, balance, quotas with their renewal, and
when the numbers were read if they are old. `unsupported` and `404` draw nothing; the other statuses are said in words.

Spec: `account.component.spec.ts`.
