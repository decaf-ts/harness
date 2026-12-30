# engine-badges

`<ngx-decaf-harness-voice-engine-badges itemText field="keywords">` (`DcfHarnessVoiceEngineBadgesComponent`): under the
text of a settings row, one small badge for each engine that uses the field.

Input: `field`, the name of the settings field. The table is `VOICE_OPTION_ENGINES` (`src/shared`); a field that is not
there is used by every engine and shows nothing. The short names are `voice.badges.engine.*`. The badges are hidden
from screen readers, which hear `voice.badges.applies` instead.

Spec: `../../layout/VoiceLayoutModel.spec.ts` (N11, N12).
