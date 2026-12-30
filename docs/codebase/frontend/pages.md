# 画面（frontend）

App Router（`web/app/`）。`/raids` 配下は `proxy.ts` が未ログインを `/api/auth/discord` にリダイレクトする。
画面はクライアントコンポーネント（`"use client"`）で、データは API Route を `fetch` して取る。

| ルート | ファイル | 内容 |
|---|---|---|
| `/` | `app/page.tsx` | トップ。`/raids` へのリンク |
| `/raids` | `app/raids/page.tsx` | ギルドを選び（`/api/guilds`、選択は `/api/session/selected-guild` に保存）、レイド一覧を表示（`/api/guilds/{guildId}/raids`）。`StatusBadge`、`RankBadge` を使う |
| `/raids/[id]` | `app/raids/[id]/page.tsx` | レイド詳細（`/api/raids/{raidId}`）。参加者と 3凸報告を 1 人 1 行にまとめて表示（`mergeMembers`）。本人・特権ユーザーには参加登録・スコア編集・3T 報告・取り消しを出す（`canEditMember`） |

- レイアウトは `app/layout.tsx`、スタイルは `app/globals.css`（Tailwind 4、ライトテーマ）。
- 代理登録（Issue #98）と順位・パーセンテージの編集（#106）の UI はまだ無い。
