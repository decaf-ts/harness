# account

`DcfHarnessUsageAccountComponent` (`ngx-decaf-harness-usage-account`): the Account group of the session info box, from
`GET /usage/accounts/<provider>` of the conversation, never with `refresh`. Plan, balance, quotas with their renewal, and
when the numbers were read if they are old. `unsupported` and `404` draw nothing; the other statuses are said in words.
Known quota names (`week`, `window`, `quota`) are translated; any other name stays as the provider gave it. A long quota
or model name is cut with an ellipsis before the number.

A provided `USAGE_ACCOUNT_TRANSPORT` replaces the HTTP client even when `apiBaseUrl` or `apiToken` is set; those inputs
make the component's own client only when the root transport was not replaced.

Spec: `account.component.spec.ts`.
