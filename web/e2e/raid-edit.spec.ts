import type { Page } from "@playwright/test";
import { EDIT_RAIDS, GUILD_A, JOINED_MEMBER, NEW_MEMBER, USER_NAME } from "./support/constants";
import { expect, test } from "./support/fixtures";

const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
const editButton = (page: Page, name: string) => page.getByRole("button", { name: `${name} を編集` });

async function openRaid(page: Page, raid: { id: number; name: string }) {
  await page.goto(`/raids/${raid.id}`);
  await expect(page.getByRole("heading", { level: 1, name: raid.name })).toBeVisible();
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

test("一般メンバーには他人の行の編集・メンバー追加が表示されず、API も 403 になる", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.readOnly);

  await expect(page.getByRole("button", { name: "参加する" })).toBeVisible();
  await expect(row(page, JOINED_MEMBER.name)).toHaveCount(1);
  await expect(editButton(page, JOINED_MEMBER.name)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "メンバーを追加" })).toHaveCount(0);

  const patch = await page.request.patch(`/api/raids/${EDIT_RAIDS.readOnly.id}/participants/${JOINED_MEMBER.id}`, {
    data: { score: 1 },
  });
  expect(patch.status()).toBe(403);
  expect((await page.request.get(`/api/guilds/${GUILD_A.id}/members`)).status()).toBe(403);
});

test("終了済みレイドでは一般メンバーに操作 UI が表示されない", async ({ page, loginAs }) => {
  await loginAs("member");
  await openRaid(page, EDIT_RAIDS.finished);

  await expect(row(page, JOINED_MEMBER.name)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /参加する|編集|3T 報告|メンバーを追加/ })).toHaveCount(0);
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

test("特権ユーザーはメンバー一覧から検索して代理登録でき、参加済みのメンバーは選べない", async ({ page, loginAs }) => {
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.addMember);

  await page.getByRole("button", { name: "メンバーを追加" }).click();
  const dialog = page.getByRole("dialog", { name: "メンバーを追加" });
  await expect(dialog.getByRole("radio", { name: JOINED_MEMBER.name })).toBeDisabled();

  await dialog.getByLabel("名前で検索").fill("未参加");
  await expect(dialog.getByRole("radio")).toHaveCount(1);
  await dialog.getByRole("radio", { name: NEW_MEMBER.name }).check();
  await dialog.getByLabel("スコア").fill("777");
  await dialog.getByRole("button", { name: "登録する" }).click();

  await expect(dialog.getByRole("status")).toContainText(`${NEW_MEMBER.name} を登録しました`);
  await expect(dialog.getByRole("radio", { name: NEW_MEMBER.name })).toBeDisabled();
  await dialog.getByRole("button", { name: "閉じる" }).click();
  await expect(row(page, NEW_MEMBER.name)).toContainText("777");
});

test("代理登録で 2 人目の登録が失敗しても、入力したスコアは残る", async ({ page, loginAs }) => {
  await loginAs("manager");
  await openRaid(page, EDIT_RAIDS.addMemberRetry);
  await page.getByRole("button", { name: "メンバーを追加" }).click();
  const dialog = page.getByRole("dialog", { name: "メンバーを追加" });

  await dialog.getByRole("radio", { name: USER_NAME }).check();
  await dialog.getByLabel("スコア").fill("100");
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(dialog.getByRole("status")).toContainText(`${USER_NAME} を登録しました`);
  await expect(dialog.getByLabel("スコア")).toHaveValue("0");

  await page.route("**/participants", (route) => route.fulfill({ status: 503, json: { error: "BACKEND_ERROR" } }), {
    times: 1,
  });
  await dialog.getByRole("radio", { name: NEW_MEMBER.name }).check();
  await dialog.getByLabel("スコア").fill("500");
  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(dialog.getByRole("alert")).toContainText("操作に失敗しました");
  await expect(dialog.getByLabel("スコア")).toHaveValue("500");

  await dialog.getByRole("button", { name: "登録する" }).click();
  await expect(row(page, NEW_MEMBER.name)).toContainText("500");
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

test.describe("スマホ幅", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("横スクロールなしで編集と代理登録ができる", async ({ page, loginAs }) => {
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

    await page.getByRole("button", { name: "メンバーを追加" }).click();
    const add = page.getByRole("dialog", { name: "メンバーを追加" });
    await add.getByRole("radio", { name: NEW_MEMBER.name }).check();
    await add.getByRole("button", { name: "登録する" }).click();
    await expect(add.getByRole("status")).toContainText("登録しました");
    expect(await overflow()).toBe(false);
  });
});
