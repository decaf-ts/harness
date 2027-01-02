import type { GenuiLayoutHints } from './spec'
import type { GenuiText, GenuiEntityCard, GenuiPopover, GenuiLink, GenuiImageGroup, GenuiImage, GenuiAudio, GenuiVideo, GenuiBadge, GenuiHero, GenuiIcon, GenuiCallout, GenuiCode, GenuiCopy, GenuiDivider, GenuiAvatar, GenuiSpacer, GenuiArrow } from './content'
import type { GenuiEditor, GenuiButton, GenuiInput, GenuiSelect, GenuiDatePicker, GenuiSegmentedControl, GenuiCheckbox, GenuiChoices, GenuiRadio, GenuiSubmit, GenuiSwitch, GenuiSlider, GenuiTextarea, GenuiQuiz } from './inputs'
import type { GenuiBlocks, GenuiRow, GenuiCol, GenuiGrid, GenuiCard, GenuiList, GenuiTabs, GenuiSteps, GenuiAccordion, GenuiCarousel, GenuiCompare, GenuiBreadcrumb } from './layout'
import type { GenuiTable, GenuiChart, GenuiPlot, GenuiProgress, GenuiKeyValue, GenuiDiff, GenuiJson, GenuiTimeline, GenuiFileTree, GenuiStat, GenuiEChart } from './data'
import type { GenuiDiagram, GenuiScene3D, GenuiMermaid, GenuiSvg, GenuiVisual, GenuiMap } from './diagrams'
import type { GenuiSchedule, GenuiGantt } from './schedule'
import type { GenuiXPost, GenuiLinkedInPost } from './social'

/**
 * @description Any renderable GenUI node
 * @summary A discriminated union of every whitelisted component, intersected
 * with the shared {@link GenuiLayoutHints} so every node can be conditionally
 * shown, enabled, or spanned. Consumers should switch on `type`; unknown types
 * are handled by the renderer fallback.
 * @typedef {GenuiText|GenuiRow|GenuiCol|GenuiGrid|GenuiCard|GenuiButton|GenuiInput|GenuiSelect|GenuiDatePicker|GenuiSegmentedControl|GenuiCheckbox|GenuiLink|GenuiImage|GenuiImageGroup|GenuiCompare|GenuiChoices|GenuiCarousel|GenuiAudio|GenuiVideo|GenuiBadge|GenuiStat|GenuiHero|GenuiProgress|GenuiDivider|GenuiList|GenuiTable|GenuiChart|GenuiTabs|GenuiAvatar|GenuiSpacer|GenuiPlot|GenuiCallout|GenuiSteps|GenuiKeyValue|GenuiDiff|GenuiJson|GenuiCode|GenuiRadio|GenuiSubmit|GenuiSwitch|GenuiSlider|GenuiTextarea|GenuiAccordion|GenuiCopy|GenuiMermaid|GenuiSvg|GenuiVisual|GenuiScene3D|GenuiMap|GenuiTimeline|GenuiFileTree|GenuiBreadcrumb|GenuiQuiz|GenuiDiagram|GenuiIcon|GenuiBlocks|GenuiArrow|GenuiEditor|GenuiEntityCard|GenuiPopover|GenuiEChart|GenuiSchedule|GenuiGantt|GenuiXPost|GenuiLinkedInPost} GenuiNode
 * @memberOf module:gen-ui
 */
export type GenuiNode = (
  | GenuiText
  | GenuiRow
  | GenuiCol
  | GenuiGrid
  | GenuiCard
  | GenuiButton
  | GenuiInput
  | GenuiSelect
  | GenuiDatePicker
  | GenuiSegmentedControl
  | GenuiCheckbox
  | GenuiLink
  | GenuiImage
  | GenuiImageGroup
  | GenuiCompare
  | GenuiChoices
  | GenuiCarousel
  | GenuiAudio
  | GenuiVideo
  | GenuiBadge
  | GenuiStat
  | GenuiHero
  | GenuiProgress
  | GenuiDivider
  | GenuiList
  | GenuiTable
  | GenuiChart
  | GenuiTabs
  | GenuiAvatar
  | GenuiSpacer
  | GenuiPlot
  | GenuiCallout
  | GenuiSteps
  | GenuiKeyValue
  | GenuiDiff
  | GenuiJson
  | GenuiCode
  | GenuiRadio
  | GenuiSubmit
  | GenuiSwitch
  | GenuiSlider
  | GenuiTextarea
  | GenuiAccordion
  | GenuiCopy
  | GenuiMermaid
  | GenuiSvg
  | GenuiVisual
  | GenuiScene3D
  | GenuiMap
  | GenuiTimeline
  | GenuiFileTree
  | GenuiBreadcrumb
  | GenuiQuiz
  | GenuiDiagram
  | GenuiIcon
  | GenuiBlocks
  | GenuiArrow
  | GenuiEditor
  | GenuiEntityCard
  | GenuiPopover
  | GenuiEChart
  | GenuiSchedule
  | GenuiGantt
  | GenuiXPost
  | GenuiLinkedInPost
) &
  GenuiLayoutHints;
