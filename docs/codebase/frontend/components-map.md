# コンポーネント（frontend）

共通部品は `web/app/_components/`。

| ファイル | export | 内容 |
|---|---|---|
| `ui.tsx` | `BrandMark`、`SiteHeader`、`LogoutButton`、`Card`、`StateScreen`、`Spinner` | レイアウトと状態表示 |
| `ui.tsx` | `StatusBadge`、`DifficultyBadge`、`RankBadge` | 進行中 / 終了、難易度、順位のバッジ |
| `ui.tsx` | `primaryButtonClass`、`secondaryButtonClass`、`dangerButtonClass`、`formatDateTime` | ボタンの Tailwind クラス、日時の表示形式 |
| `raid.ts` | `isRaidActive`、`reportTime`、`compareReportsByTime`、`mergeMembers` | レイドが進行中かの判定、報告の並べ替え、参加者と報告の統合 |
| `raid-edit.ts` | `canEditMember`、`parseScoreInput`、`cancelReportWarning`、`describeEditError`、`sendRaidEdit` など | 参加者・3T 報告の操作の出し分け、入力の解釈、文言、API Route の呼び出し |
| `use-raid-editor.ts` | `useRaidEditor` | 操作を送り、終わったら再取得する。実行中・エラーの状態を持つ |
| `dialog.tsx` | `Dialog`、`ConfirmDialog` | `<dialog>` のモーダルと確認ダイアログ。表示中だけマウントする |
| `edit-form.tsx` | `ScoreForm`、`EditErrorMessage`、`ErrorMessage`、`LoginLink`、`inputClass` | スコア入力とエラー表示 |
| `participant-editor.tsx` | `JoinPanel`、`EditMemberDialog` | 本人の参加登録、1 人分の編集 |
| `add-member-dialog.tsx` | `AddMemberDialog` | メンバー一覧からの代理登録 |
| `use-now.ts` | `useNow` | 現在時刻を一定間隔（既定 30 秒）で更新するフック |

- コンポーネントライブラリは使わず、Tailwind のクラスで組む。
- 新しい共通部品は `_components/` に置く（`_` 付きのフォルダはルートにならない）。
