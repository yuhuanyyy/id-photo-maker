import { expect, test } from "@playwright/test";
import { readFile, stat } from "node:fs/promises";

test("backgrounds, comparison, grid, drag, zoom, keyboard and reset work", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "导出证件照", exact: true }),
  ).toBeEnabled();
  const canvas = page.locator("canvas").first();
  const corner = () =>
    canvas.evaluate((element) =>
      Array.from(element.getContext("2d")!.getImageData(0, 0, 1, 1).data),
    );

  for (const [name, rgb] of [
    ["白色", [255, 255, 255, 255]],
    ["浅灰色", [233, 235, 238, 255]],
    ["浅蓝色", [194, 221, 243, 255]],
  ] as const) {
    await page
      .getByRole("button", { name: `使用${name}背景`, exact: true })
      .click();
    await expect.poll(corner).toEqual([...rgb]);
  }
  await page.getByRole("button", { name: "使用白色背景", exact: true }).click();
  await page.getByRole("button", { name: "原图对比", exact: true }).click();
  await expect.poll(corner).not.toEqual([255, 255, 255, 255]);
  await page.getByRole("button", { name: "返回编辑", exact: true }).click();
  await expect.poll(corner).toEqual([255, 255, 255, 255]);

  await page
    .getByRole("switch", { name: "显示红色辅助网格", exact: true })
    .click();
  await expect(page.getByTestId("photo-grid")).toHaveAttribute(
    "data-visible",
    "false",
  );
  const before = await canvas.evaluate((element) => element.toDataURL());
  const box = await page.locator(".photo-frame").boundingBox();
  await page.mouse.move(box!.x + 100, box!.y + 100);
  await page.mouse.down();
  await page.mouse.move(box!.x + 130, box!.y + 120, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => canvas.evaluate((element) => element.toDataURL()))
    .not.toBe(before);
  await page.getByRole("button", { name: "重置画面", exact: true }).click();
  await expect
    .poll(() => canvas.evaluate((element) => element.toDataURL()))
    .toBe(before);

  await page.locator(".photo-frame").focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => canvas.evaluate((element) => element.toDataURL()))
    .not.toBe(before);
  await page.getByRole("button", { name: "照片居中", exact: true }).click();
  await expect
    .poll(() => canvas.evaluate((element) => element.toDataURL()))
    .toBe(before);
  await page.locator("#editor-zoom").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#editor-zoom")).toHaveValue("101");
  await page.getByRole("button", { name: "放大照片", exact: true }).click();
  await expect(page.locator("#editor-zoom")).toHaveValue("106");
  await page.getByRole("button", { name: "重置画面", exact: true }).click();
  await expect(page.locator("#editor-zoom")).toHaveValue("100");
  expect(errors).toEqual([]);
});

test("all backgrounds export valid 480x640 JPGs within the size range, without grids", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  for (const [name, rgb] of [
    ["浅蓝色", [194, 221, 243]],
    ["白色", [255, 255, 255]],
    ["浅灰色", [233, 235, 238]],
  ] as const) {
    await page
      .getByRole("button", { name: `使用${name}背景`, exact: true })
      .click();
    await page.getByRole("button", { name: "导出证件照", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("photo-grid")).toHaveAttribute(
      "data-visible",
      "true",
    );
    await dialog.locator(".photo-frame").focus();
    await page.keyboard.press("ArrowDown");
    await dialog.getByRole("button", { name: "重置构图", exact: true }).click();
    const downloadButton = dialog.getByRole("button", {
      name: "下载 JPG 照片",
      exact: true,
    });
    await expect(downloadButton).toBeEnabled();
    const pending = page.waitForEvent("download");
    await downloadButton.click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(/\.jpg$/);
    const path = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(path);
    const file = await readFile(path);
    const info = await stat(path);
    expect(file.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(info.size).toBeGreaterThanOrEqual(20 * 1024);
    expect(info.size).toBeLessThanOrEqual(40_000);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const records = JSON.parse(
            localStorage.getItem("fangcun-photo-history-v1") || "[]",
          );
          return records[0]?.background ?? "";
        }),
      )
      .toBe(name);
    const output = await page.evaluate(async () => {
      const record = JSON.parse(
        localStorage.getItem("fangcun-photo-history-v1")!,
      )[0];
      const image = new Image();
      image.src = record.dataUrl;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 640;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return {
        width: image.naturalWidth,
        height: image.naturalHeight,
        pixel: Array.from(context.getImageData(80, 12, 1, 1).data),
      };
    });
    expect(output.width).toBe(480);
    expect(output.height).toBe(640);
    rgb.forEach((value, index) =>
      expect(Math.abs(output.pixel[index] - value)).toBeLessThanOrEqual(4),
    );
    await dialog.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  }
  await page.reload();
  await page.getByRole("button", { name: "导出记录", exact: true }).click();
  await expect(page.locator(".history-item")).toHaveCount(3);
  await page
    .getByRole("button", { name: "删除此记录", exact: true })
    .first()
    .click();
  await expect(page.locator(".history-item")).toHaveCount(2);
});

test("uploaded portraits are segmented locally and invalid files get clear errors", async ({
  page,
}) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (
      !request.url().startsWith("http://localhost:5173") &&
      !request.url().startsWith("blob:") &&
      !request.url().startsWith("data:")
    )
      externalRequests.push(request.url());
  });
  await page.goto("/");
  await page
    .locator("input[type=file]")
    .setInputFiles("public/images/portrait.jpg");
  await expect(page.locator(".sample-label")).toHaveText(
    "你的照片 · 本地编辑",
    { timeout: 60_000 },
  );
  await page.getByRole("button", { name: "使用白色背景", exact: true }).click();
  await expect
    .poll(() =>
      page
        .locator("canvas")
        .evaluate((canvas) =>
          Array.from(canvas.getContext("2d")!.getImageData(0, 0, 1, 1).data),
        ),
    )
    .toEqual([255, 255, 255, 255]);
  await page.locator("input[type=file]").setInputFiles({
    name: "not-a-photo.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a photo"),
  });
  await expect(page.getByRole("alert")).toContainText(
    "浏览器无法解码这张图片",
  );
  expect(externalRequests).toEqual([]);
});

test("solid and noisy images both produce valid JPGs in the required size range", async ({
  page,
}) => {
  await page.goto("/");
  const outputs = await page.evaluate(async () => {
    const { compressJpeg } = await import("/src/utils/photo.ts");
    const results = [];
    for (const noise of [false, true]) {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 640;
      const context = canvas.getContext("2d")!;
      if (noise) {
        const image = context.createImageData(480, 640);
        for (let i = 0; i < image.data.length; i += 4) {
          image.data[i] = Math.random() * 255;
          image.data[i + 1] = Math.random() * 255;
          image.data[i + 2] = Math.random() * 255;
          image.data[i + 3] = 255;
        }
        context.putImageData(image, 0, 0);
      } else {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, 480, 640);
      }
      const blob = await compressJpeg(canvas);
      const decoded = await createImageBitmap(blob);
      results.push({
        size: blob.size,
        width: decoded.width,
        height: decoded.height,
        type: blob.type,
      });
      decoded.close();
    }
    return results;
  });
  for (const result of outputs) {
    expect(result.size).toBeGreaterThanOrEqual(20 * 1024);
    expect(result.size).toBeLessThanOrEqual(40_000);
    expect(result.width).toBe(480);
    expect(result.height).toBe(640);
    expect(result.type).toBe("image/jpeg");
  }
});

test("mobile editor and dialogs remain usable without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByRole("button", { name: "使用指南", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "放大预览", exact: true }).click();
  await expect(
    page.getByRole("dialog").getByTestId("photo-grid"),
  ).toBeVisible();
  await page.getByRole("button", { name: "确认并导出", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "下载 JPG 照片", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await page.getByRole("button", { name: "查看导出记录", exact: true }).click();
  await expect(page.locator(".empty-history")).toBeVisible();
  await page.getByRole("button", { name: "去制作证件照", exact: true }).click();
  await expect(page.locator(".workspace")).toBeVisible();
});

test("clarity detection shows its rule, score and concrete fixes", async ({
  page,
}) => {
  await page.goto("/");
  const report = page.getByTestId("quality-report");
  await expect(report).toContainText("清晰 · 可放心导出");
  await expect(report).toContainText("拉普拉斯方差");
  const scoreOf = async () =>
    Number(
      (
        await report
          .locator(".quality-metric")
          .nth(1)
          .locator("strong")
          .innerText()
      )
        .split("/")[0]
        .trim(),
    );
  const clearScore = await scoreOf();
  expect(clearScore).toBeGreaterThanOrEqual(30);

  const blurred = await page.evaluate(async () => {
    const image = new Image();
    image.src = "/images/portrait.jpg";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d")!;
    context.filter = "blur(6px)";
    context.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "blurry.png",
    mimeType: "image/png",
    buffer: Buffer.from(blurred.split(",")[1], "base64"),
  });
  await expect(report).toContainText("模糊 · 建议更换照片");
  await expect(report).toContainText("如何解决");
  await expect(report).toContainText("避免聊天截图");
  expect(await scoreOf()).toBeLessThan(15);
});

test("any photo can be imported even when cutout assets are unavailable", async ({
  page,
}) => {
  const reasons: string[] = [];
  page.on("pageerror", (error) => reasons.push(error.message));
  await page.goto("/");
  // Simulate the deployment where the wasm/model files are not served.
  await page.route("**/wasm/**", (route) => route.abort());
  await page.route("**/models/**", (route) => route.abort());

  const photo = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1400;
    canvas.height = 933;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 0, 933);
    gradient.addColorStop(0, "#7fb3e0");
    gradient.addColorStop(1, "#5b7a4a");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1400, 933);
    context.fillStyle = "#3d5a80";
    context.beginPath();
    context.moveTo(200, 700);
    context.lineTo(600, 300);
    context.lineTo(1000, 700);
    context.fill();
    return canvas.toDataURL("image/png");
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "landscape.png",
    mimeType: "image/png",
    buffer: Buffer.from(photo.split(",")[1], "base64"),
  });

  await expect(page.locator(".sample-label")).toHaveText(
    "你的照片 · 本地编辑",
    { timeout: 60_000 },
  );
  await expect(page.locator(".toast")).toContainText("照片已导入");
  await expect(page.locator(".toast")).toContainText("未能自动换底");
  await expect(page.locator(".background-fallback-note")).toBeVisible();
  // The photo is in the editor and can still be framed and exported.
  await expect(page.getByRole("button", { name: "导出证件照" })).toBeEnabled();
  await page.getByRole("button", { name: "导出证件照", exact: true }).click();
  const downloadButton = page
    .getByRole("dialog")
    .getByRole("button", { name: "下载 JPG 照片", exact: true });
  await expect(downloadButton).toBeEnabled();
  const pending = page.waitForEvent("download");
  await downloadButton.click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/\.jpg$/);
  expect(reasons).toEqual([]);
});

test("undecodable files such as HEIC are rejected with a clear reason", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("input[type=file]").setInputFiles({
    name: "photo.heic",
    mimeType: "image/heic",
    buffer: Buffer.from("not a real heic file"),
  });
  await expect(page.getByRole("alert")).toContainText("HEIC");
  await expect(page.locator(".sample-label")).toHaveText(
    "示例照片 · 可直接体验",
  );
});
