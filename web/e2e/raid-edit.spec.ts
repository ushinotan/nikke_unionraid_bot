import type { Page } from "@playwright/test";
import { E2E_BACKEND_URL, E2E_INTERNAL_API_TOKEN, EDIT_RAIDS, JOINED_MEMBER, USER_NAME } from "./support/constants";
import { expect, test } from "./support/fixtures";

const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
const editButton = (page: Page, name: string) => page.getByRole("button", { name: `${name} を編集` });

async function openRaid(page: Page, raid: { id: number; name: string }) {
  await page.goto(`/raids/${raid.id}`);
  await expect(page.getByRole("heading", { level: 1, name: raid.name })).toBeVisible();
}

/** 画面を開いている間に、Discord や他の人が変更した状態を作る（モックバックエンドを直接呼ぶ） */
async function changeElsewhere(method: string, path: string, body?: object) {
  const response = await fetch(`${E2E_BACKEND_URL}/api/raids/${path}`, {
    method,
    headers: { "X-Internal-Api-Token": E2E_INTERNAL_API_TOKEN, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  expect(response.ok).toBe(true);
}

test("一般メンバーは参加登録・スコア編集・参加取り消しができる", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.self);

  await page.getByLabel("スコア").fill("500");
  await page.getByRole("button", { name: "参加する" }).click();
  await expect(row(page, USER_NAME)).toContainText("500");
  await expect(page.getByRole("button", { name: "参加する" })).toHaveCount(0);

  await editButton(page, USER_NAME).click();
  const dialog = page.getByRole("dialog", { name: USER_NAME });
  await dialog.getByLabel("スコア").fill("-1");
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(dialog.getByRole("alert")).toContainText("0 以上の整数");
  await dialog.getByLabel("スコア").fill("12345");
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(dialog.getByRole("status")).toContainText("保存しました");
  await expect(row(page, USER_NAME)).toContainText("12,345");

  // 確認ダイアログでやめると何も起きない
  await dialog.getByRole("button", { name: "参加を取り消す" }).click();
  const confirm = page.getByRole("dialog", { name: "参加を取り消しますか" });
  await expect(confirm).toContainText("3T 報告");
  await confirm.getByRole("button", { name: "やめる" }).click();
  await expect(row(page, USER_NAME)).toHaveCount(1);

  await dialog.getByRole("button", { name: "参加を取り消す" }).click();
  await confirm.getByRole("button", { name: "取り消す" }).click();
  await expect(row(page, USER_NAME)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "参加する" })).toBeVisible();
});

test("3T 報告で自動参加し、報告が 0 件になると参加者から消える", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.selfReport);

  await page.getByRole("button", { name: "NORMAL を 3T 報告" }).click();
  await expect(row(page, USER_NAME)).toContainText("3T");

  await editButton(page, USER_NAME).click();
  const dialog = page.getByRole("dialog", { name: USER_NAME });
  await dialog.getByRole("button", { name: "HARD を 3T 報告" }).click();

  await dialog.getByRole("button", { name: "NORMAL の報告を取り消す" }).click();
  const confirmNormal = page.getByRole("dialog", { name: "NORMAL の 3T 報告を取り消しますか" });
  await expect(confirmNormal).toContainText("HARD の報告が残る");
  await confirmNormal.getByRole("button", { name: "取り消す" }).click();
  await expect(dialog.getByRole("button", { name: "NORMAL を 3T 報告" })).toBeVisible();

  await dialog.getByRole("button", { name: "HARD の報告を取り消す" }).click();
  const confirmHard = page.getByRole("dialog", { name: "HARD の 3T 報告を取り消しますか" });
  await expect(confirmHard).toContainText("0 件になる");
  await confirmHard.getByRole("button", { name: "取り消す" }).click();
  await expect(row(page, USER_NAME)).toHaveCount(0);
});

test("一般メンバーには他人の行の編集が表示されず、API も 403 になる", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.readOnly);

  await expect(page.getByRole("button", { name: "参加する" })).toBeVisible();
  await expect(row(page, JOINED_MEMBER.name)).toHaveCount(1);
  await expect(editButton(page, JOINED_MEMBER.name)).toHaveCount(0);

  const patch = await page.request.patch(`/api/raids/${EDIT_RAIDS.readOnly.id}/participants/${JOINED_MEMBER.id}`, {
    data: { score: 1 },
  });
  expect(patch.status()).toBe(403);
});

test("終了済みレイドでは一般メンバーに操作 UI が表示されない", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.finished);

  await expect(row(page, JOINED_MEMBER.name)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /参加する|編集|3T 報告/ })).toHaveCount(0);
});

test("特権ユーザーは終了済みレイドの他人を編集できる", async ({ page, loginAs }) => {
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.privileged);

  await editButton(page, JOINED_MEMBER.name).click();
  const dialog = page.getByRole("dialog", { name: JOINED_MEMBER.name });
  await expect(dialog.getByLabel("スコア")).toHaveValue("1000");
  await dialog.getByLabel("スコア").fill("2000");
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(row(page, JOINED_MEMBER.name)).toContainText("2,000");
  await dialog.getByRole("button", { name: "HARD を 3T 報告" }).click();
  await expect(dialog.getByRole("button", { name: "HARD の報告を取り消す" })).toBeVisible();
});

test("操作が拒否されると理由を表示し、権限情報が古ければ再ログインを案内する", async ({ page, loginAs }) => {
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.finished);
  await editButton(page, JOINED_MEMBER.name).click();

  // 画面を開いた後に権限情報の期限が切れた状態にする
  await loginAs("staleManager");
  const dialog = page.getByRole("dialog", { name: JOINED_MEMBER.name });
  await dialog.getByRole("button", { name: "HARD を 3T 報告" }).click();
  await expect(dialog.getByRole("alert")).toContainText("もう一度ログイン");
  await expect(dialog.getByRole("alert").getByRole("link", { name: "ログインし直す" })).toBeVisible();

  await page.reload();
  await expect(page.getByText("サーバー管理者の方は")).toBeVisible();
});

test("確認ダイアログで Esc を押しても、編集ダイアログと入力中のスコアは残る", async ({ page, loginAs }) => {
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.confirmEsc);
  await editButton(page, JOINED_MEMBER.name).click();
  const dialog = page.getByRole("dialog", { name: JOINED_MEMBER.name });
  await dialog.getByLabel("スコア").fill("4321");
  await dialog.getByRole("button", { name: "参加を取り消す" }).click();
  const confirm = page.getByRole("dialog", { name: "参加を取り消しますか" });
  await expect(confirm).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(dialog.getByLabel("スコア")).toHaveValue("4321");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("参加を取り消した後に参加し直しても、編集ダイアログは開かない", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.rejoin);
  await page.getByRole("button", { name: "参加する" }).click();
  await editButton(page, USER_NAME).click();
  await page.getByRole("button", { name: "参加を取り消す" }).click();
  await page.getByRole("button", { name: "取り消す", exact: true }).click();
  await expect(row(page, USER_NAME)).toHaveCount(0);

  await page.getByRole("button", { name: "参加する" }).click();
  await expect(row(page, USER_NAME)).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("報告の取り消しは最新の報告で確認文を決め、参加者も削除されたら伝える", async ({ page, loginAs }) => {
  const raidId = EDIT_RAIDS.staleReport.id;
  await changeElsewhere("POST", `${raidId}/reports`, {
    userId: JOINED_MEMBER.id,
    username: JOINED_MEMBER.name,
    difficulty: "hard",
  });
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.staleReport);
  await editButton(page, JOINED_MEMBER.name).click();
  await changeElsewhere("DELETE", `${raidId}/reports/${JOINED_MEMBER.id}/hard`);

  await page.getByRole("button", { name: "NORMAL の報告を取り消す" }).click();
  const confirm = page.getByRole("dialog", { name: "NORMAL の 3T 報告を取り消しますか" });
  await expect(confirm).toContainText("0 件になる");
  await confirm.getByRole("button", { name: "取り消す" }).click();
  await expect(row(page, JOINED_MEMBER.name)).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("参加者とスコアも削除されました");
});

test("すでに取り消された報告を取り消そうとすると、確認せずに理由を表示する", async ({ page, loginAs }) => {
  const raidId = EDIT_RAIDS.staleCancelled.id;
  await changeElsewhere("POST", `${raidId}/reports`, {
    userId: JOINED_MEMBER.id,
    username: JOINED_MEMBER.name,
    difficulty: "hard",
  });
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.staleCancelled);
  await editButton(page, JOINED_MEMBER.name).click();
  await changeElsewhere("DELETE", `${raidId}/reports/${JOINED_MEMBER.id}/hard`);

  const dialog = page.getByRole("dialog", { name: JOINED_MEMBER.name });
  await dialog.getByRole("button", { name: "HARD の報告を取り消す" }).click();
  await expect(dialog.getByRole("alert")).toContainText("すでに取り消されている");
  await expect(dialog.getByRole("button", { name: "HARD を 3T 報告" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

test("再取得でスコアが変わったら、未編集の入力欄だけに反映する", async ({ page, loginAs }) => {
  const path = `${EDIT_RAIDS.staleScore.id}/participants/${JOINED_MEMBER.id}`;
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.staleScore);
  await editButton(page, JOINED_MEMBER.name).click();
  const dialog = page.getByRole("dialog", { name: JOINED_MEMBER.name });

  await changeElsewhere("PATCH", path, { score: 1900 });
  await dialog.getByRole("button", { name: "HARD を 3T 報告" }).click();
  await expect(dialog.getByLabel("スコア")).toHaveValue("1900");

  await dialog.getByLabel("スコア").fill("5555");
  await changeElsewhere("PATCH", path, { score: 2900 });
  await dialog.getByRole("button", { name: "HARD の報告を取り消す" }).click();
  await page.getByRole("button", { name: "やめる" }).click();
  await expect(row(page, JOINED_MEMBER.name)).toContainText("2,900");
  await expect(dialog.getByLabel("スコア")).toHaveValue("5555");
});

test.describe("スマホ幅", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("横スクロールなしで編集ができる", async ({ page, loginAs }) => {
    await loginAs("manager");
    await openRaid(page, EDIT_RAIDS.mobile);

    // 表は横スクロールできる枠の中にあるため、ページ全体だけでなく表の幅も確かめる
    const overflow = () =>
      page.evaluate(() => {
        const wrapper = document.querySelector("table")!.parentElement!;
        return [document.documentElement, wrapper].some((el) => el.scrollWidth > el.clientWidth);
      });
    expect(await overflow()).toBe(false);

    await editButton(page, JOINED_MEMBER.name).click();
    const edit = page.getByRole("dialog", { name: JOINED_MEMBER.name });
    await edit.getByLabel("スコア").fill("2147483647");
    await edit.getByRole("button", { name: "保存" }).click();
    await expect(edit.getByRole("status")).toContainText("保存しました");
    await edit.getByRole("button", { name: "閉じる" }).click();
    expect(await overflow()).toBe(false);
  });
});
