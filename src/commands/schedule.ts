import {
  CanvasRenderingContext2D,
  createCanvas,
  loadImage,
  registerFont,
} from "canvas";
import { format, parseISO, startOfWeek, endOfWeek } from "date-fns";
import {
  SlashCommandBuilder,
  AttachmentBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import _ from "lodash";
import { groupScheduleByWeek } from "../util/schedule/group.ts";
import type { Schedule, GroupedScheduleWeek } from "../util/schedule/types.ts";
import dotenv from "dotenv";
import {
  getLogoBrightness,
  getOrDownloadLogo,
} from "../util/schedule/logoCache.ts";

dotenv.config();

registerFont("assets/fonts/MPLUS2-Bold.ttf", {
  family: "M PLUS 2",
  weight: "bold",
});

const BANNER_PATH = "assets/banner.jpg";
const MIN_SCHEDULE_WIDTH = 1000; // px

const theme = {
  card: {
    height: 48,
    radius: 18,
    gap: 12,
    paddingX: 0,
    background: "#151515",
    shadowColor: "rgba(0,0,0,0.16)",
    shadowBlur: 12,
    rowGap: 6,
    titleFontSize: 22,
    descriptionFontSize: 22,
    titleColor: "#EAEAEA",
    descriptionColor: "#888888",
    timeColor: "#888888",
    iconOffset: 32,
    iconPadding: 6,
    iconBg: "#EAEAEA",
    iconShadow: {
      color: "rgba(0,0,0,0.10)",
      blur: 4,
    },
    fontFamily: '"M PLUS 2", "Open Sans", "Inter", Sans',
    titleFont: (weight = "bold") =>
      `${weight} 22px "M PLUS 2", "Open Sans", "Inter", Sans`,
    descriptionFont: (weight = "normal") =>
      `${weight} 22px "M PLUS 2", "Open Sans", "Inter", Sans`,
    logoBoxSize: 0,
    logoBoxColorDark: "#151515",
    logoBoxColorLight: "#EAEAEA",
    logoBoxHeight: 48,
    emptyText: "> No stream <",
    emptyTextFont: 'bold 22px "M PLUS 2", "Open Sans", "Inter", Sans',
    emptyTextColor: "#888888",
  },
  header: {
    height: 52,
    background: "#F5BF03",
    textColor: "#232323",
    font: 'bold 32px "M PLUS 2", "Open Sans", "Inter", Sans',
  },
  weekBar: {
    height: 52,
    background: "#151515",
    textColor: "#F5BF03",
    font: 'bold 28px "M PLUS 2", "Open Sans", "Inter", Sans',
  },
  timeBar: {
    height: 36,
    background: "#313131",
    font: 'bold 20px "M PLUS 2", "Open Sans", "Inter", Sans',
    color: "#EAEAEA",
    iconSize: 24,
    gap: 10,
  },
  canvas: {
    width: 0,
    background: "#080808",
  },
  footer: {
    font: 'bold 22px "M PLUS 2", "Open Sans", "Inter", Sans',
    heightPerLine: 26,
    background: "#232323",
    textColor: "#EAEAEA",
    paddingY: 0,
    radius: 18,
    gap: 12,
    paddingX: 0,
  },
  platform: {
    gap: 10,
  },
  padding: 16,
};

const platformIdMap = new Map([
  [1, "patreon"],
  [2, "youtube"],
  [3, "youtube extra"],
  [4, "twitch"],
]);

async function getPlatformIcon(platformName: string) {
  const name = (platformName || "").toLowerCase();
  if (name === "youtube") {
    return await loadImage(
      Buffer.from(
        `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#FF0000" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"/><path fill="#fff" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>`,
      ),
    );
  }
  if (name === "youtube extra") {
    return await loadImage(
      Buffer.from(
        `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#4CA121" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"/><path fill="#fff" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>`,
      ),
    );
  }
  if (name === "patreon") {
    return await loadImage(
      Buffer.from(
        `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#000000" d="M22.957 7.21c-.004-3.064-2.391-5.576-5.191-6.482-3.478-1.125-8.064-.962-11.384.604C2.357 3.231 1.093 7.391 1.046 11.54c-.039 3.411.302 12.396 5.369 12.46 3.765.047 4.326-4.804 6.068-7.141 1.24-1.662 2.836-2.132 4.801-2.618 3.376-.836 5.678-3.501 5.673-7.031Z"/></svg>`,
      ),
    );
  }
  if (name === "twitch") {
    return await loadImage(
      Buffer.from(
        `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#9147FF" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>`,
      ),
    );
  }
  return undefined;
}

export function episodesToRanges(episodes: number[]): string {
  if (!episodes || episodes.length === 0) return "";
  const sorted = _.sortBy(_.uniq(episodes));
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}-${end}`);
      start = end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`);
  return ranges.join(", ");
}

async function calculateMinCanvasWidth(
  weekdays: GroupedScheduleWeek,
  ctx: CanvasRenderingContext2D,
) {
  const {
    logoBoxSize,
    titleFont,
    descriptionFont,
    iconOffset,
    iconPadding,
    fontFamily,
  } = theme.card;
  const timeFont = theme.timeBar.font;
  const timeBoxGap = 24;
  const afterTimeGap = 138;
  let maxWidth = 0;

  const platformIconSize = theme.timeBar.iconSize;
  const platformGap = theme.platform.gap;

  for (const weekday of weekdays) {
    for (const timeGroup of weekday.entries) {
      let entriesArr: any[] = [];
      switch (timeGroup.type) {
        case "anime":
          entriesArr = Object.values(_.groupBy(timeGroup.entries, "animeId"));
          break;
        case "misc":
          entriesArr = timeGroup.entries.map((e) => [e]);
          break;
      }
      for (const group of entriesArr) {
        let lines: string[] = [];
        for (const entry of group) {
          const title =
            entry.shortTitle ||
            entry.titleEnglish ||
            entry.titleRomaji ||
            entry.titleNative ||
            entry.title;
          const desc =
            entry.episodes && entry.episodes.length
              ? episodesToRanges(entry.episodes)
              : entry.description || "";
          lines.push(`${title}${desc ? ` (${desc})` : ""}`);
        }
        ctx.font = timeFont;
        const timeStr = `(17:30 BST)`;
        const timeWidth = ctx.measureText(timeStr).width;

        let textWidth = 0;
        for (const line of lines) {
          ctx.font = titleFont("bold");
          const titleOnly = line.replace(/\s*\(.+\)$/, "");
          let width = ctx.measureText(titleOnly).width;
          const match = line.match(/\((.+)\)$/);
          if (match) {
            ctx.font = descriptionFont("bold");
            width += ctx.measureText(` (${match[1]})`).width;
          }
          textWidth = Math.max(width, textWidth);
        }

        const platforms = group[0]?.platformIds ?? group[0]?.platforms ?? [];
        let iconWidth = 0;
        if (platforms.length > 0) {
          iconWidth =
            platforms.length * platformIconSize +
            (platforms.length - 1) * platformGap +
            iconPadding * 2;
        }

        const totalWidth =
          logoBoxSize +
          timeBoxGap +
          timeWidth +
          afterTimeGap +
          textWidth +
          8 +
          iconOffset +
          iconWidth;

        maxWidth = Math.max(maxWidth, totalWidth);
      }
    }
  }
  return Math.ceil(maxWidth + theme.padding * 2);
}

function formatTimeBST(dateStr: string, timeStr: string) {
  if (!dateStr || !timeStr) return "TBA";
  const dateObj = new Date(`${dateStr}T${timeStr}Z`);
  const bstHour = (dateObj.getUTCHours() + 1) % 24;
  return `${String(bstHour).padStart(2, "0")}:${String(dateObj.getUTCMinutes()).padStart(2, "0")} GMT`;
}

async function drawCardWithTime(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  _height: number,
  radius: number,
  entries: Array<{ time: string; title: string; description: string }>,
  platforms: Array<number>,
  iconSize: number,
  platformGap: number,
  cardHeight: number,
  rounded: boolean = true,
  logoUrl?: string,
  isEmptyCard?: boolean,
) {
  const {
    background,
    shadowColor,
    shadowBlur,
    titleFont,
    descriptionFont,
    titleColor,
    descriptionColor,
    timeColor,
    iconOffset,
    iconPadding,
    iconShadow,
    iconBg,
    rowGap,
    logoBoxSize,
    logoBoxHeight,
    emptyText,
    emptyTextFont,
    emptyTextColor,
  } = theme.card;

  let logicalHeight = cardHeight;
  if (entries.length > 1) {
    logicalHeight =
      cardHeight + (theme.card.titleFontSize + rowGap) * (entries.length - 1);
  }
  const actualCardHeight = Math.max(logicalHeight, logoBoxHeight);

  ctx.save();
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = shadowBlur;
  roundRectCustom(ctx, x, y, width, actualCardHeight, radius, rounded);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.restore();

  if (isEmptyCard) {
    ctx.save();
    ctx.font = emptyTextFont;
    ctx.fillStyle = emptyTextColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emptyText, x + width / 2, y + actualCardHeight / 2);
    ctx.restore();
    return;
  }

  // ...rest of drawCardWithTime unchanged...
  const logoBoxX = x;
  const logoBoxY = y;
  let logoBoxColor = theme.card.logoBoxColorDark;
  if (logoUrl && logoBoxSize > 0) {
    const brightness = await getLogoBrightness(logoUrl, logoBoxHeight);
    if (brightness === "dark") {
      logoBoxColor = theme.card.logoBoxColorLight;
    }
  }
  if (logoBoxSize > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(logoBoxX, logoBoxY, logoBoxSize, logoBoxHeight, 12);
    ctx.fillStyle = logoBoxColor;
    ctx.fill();
    ctx.restore();
  }

  if (logoUrl && logoBoxSize > 0) {
    const logo = await getOrDownloadLogo(logoUrl, logoBoxHeight);
    if (logo) {
      const offsetX = logoBoxX + (logoBoxSize - logo.width) / 2;
      ctx.drawImage(logo.image, offsetX, logoBoxY, logo.width, logoBoxHeight);
    }
  }

  const timeBoxX = logoBoxX + logoBoxSize + 24;
  ctx.font = theme.timeBar.font;
  ctx.fillStyle = timeColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const timeY = y + actualCardHeight / 2;
  ctx.fillText(`(${entries[0].time})`, timeBoxX, timeY);

  const blockX = timeBoxX + 138;
  const totalTextHeight =
    entries.length * theme.card.titleFontSize + (entries.length - 1) * rowGap;
  let blockY = y + (actualCardHeight - totalTextHeight) / 2;
  for (const entry of entries) {
    ctx.font = titleFont("bold");
    ctx.fillStyle = titleColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    let line = `${entry.title}`;
    if (entry.description) {
      const titleWidth = ctx.measureText(line).width;
      ctx.fillText(line, blockX, blockY + theme.card.titleFontSize / 2);

      ctx.font = descriptionFont("bold");
      ctx.fillStyle = descriptionColor;
      ctx.fillText(
        ` (${entry.description})`,
        blockX + titleWidth,
        blockY + theme.card.titleFontSize / 2,
      );
    } else {
      ctx.fillText(line, blockX, blockY + theme.card.titleFontSize / 2);
    }
    blockY += theme.card.titleFontSize + rowGap;
  }

  // Platform icons (centered vertically)
  const sortedPlatforms = platforms.map((id) => platformIdMap.get(id)).sort();
  let iconX = x + width - iconOffset - iconSize + 8;
  const iconY = y + (actualCardHeight - iconSize) / 2;
  const bgPad = iconPadding;
  const bgRadius = (iconSize + bgPad * 2) / 2;
  const totalIcons = sortedPlatforms.length;

  if (totalIcons > 1) {
    const boxWidth =
      totalIcons * iconSize + (totalIcons - 1) * platformGap + bgPad * 2;
    const boxHeight = iconSize + bgPad * 2;
    const boxX = iconX - (totalIcons - 1) * (iconSize + platformGap) - bgPad;
    const boxY = y + (actualCardHeight - boxHeight) / 2;

    ctx.save();
    ctx.beginPath();
    const r = bgRadius;
    ctx.moveTo(boxX + r, boxY);
    ctx.lineTo(boxX + boxWidth - r, boxY);
    ctx.quadraticCurveTo(boxX + boxWidth, boxY, boxX + boxWidth, boxY + r);
    ctx.lineTo(boxX + boxWidth, boxY + boxHeight - r);
    ctx.quadraticCurveTo(
      boxX + boxWidth,
      boxY + boxHeight,
      boxX + boxWidth - r,
      boxY + boxHeight,
    );
    ctx.lineTo(boxX + r, boxY + boxHeight);
    ctx.quadraticCurveTo(boxX, boxY + boxHeight, boxX, boxY + boxHeight - r);
    ctx.lineTo(boxX, boxY + r);
    ctx.quadraticCurveTo(boxX, boxY, boxX + r, boxY);
    ctx.closePath();
    ctx.fillStyle = iconBg;
    ctx.shadowColor = iconShadow.color;
    ctx.shadowBlur = iconShadow.blur;
    ctx.fill();
    ctx.restore();

    let currX = boxX + bgPad;
    for (let i = 0; i < sortedPlatforms.length; i++) {
      const icon = await getPlatformIcon(sortedPlatforms[i]);
      if (icon) ctx.drawImage(icon, currX, boxY + bgPad, iconSize, iconSize);
      currX += iconSize + platformGap;
    }
  } else if (totalIcons === 1) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(
      iconX + iconSize / 2,
      iconY + iconSize / 2,
      bgRadius,
      0,
      2 * Math.PI,
      false,
    );
    ctx.fillStyle = iconBg;
    ctx.shadowColor = iconShadow.color;
    ctx.shadowBlur = iconShadow.blur;
    ctx.fill();
    ctx.restore();

    const icon = await getPlatformIcon(sortedPlatforms[0]);
    if (icon) ctx.drawImage(icon, iconX, iconY, iconSize, iconSize);
  }
}

function roundRectCustom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  rounded: boolean = true,
) {
  ctx.beginPath();
  if (rounded) {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.closePath();
}

function getWeekRangeString(weekdays: GroupedScheduleWeek): string {
  if (!weekdays.length) return "";
  const firstDate = parseISO(weekdays[0].date);
  const lastDate = parseISO(weekdays[weekdays.length - 1].date);

  // Use ordinal format (e.g. Sep 1st), always same year
  const startStr = format(firstDate, "MMM do");
  const endStr = format(lastDate, "MMM do");
  return `${startStr} - ${endStr}`;
}

export async function drawFullScheduleImage(
  weekdays: GroupedScheduleWeek,
  footerText: string,
) {
  const weekdayBoxWidth = 90;
  const cardGap = theme.card.gap;
  const cardHeight = theme.card.height;
  const cardRadius = theme.card.radius;
  const paddingX = theme.card.paddingX;
  const columnGap = 16;
  const maxLogoHeight = theme.card.logoBoxHeight;
  const padding = theme.padding;

  // --- Pre-calculate all unique logos and set logoBoxSize ---
  const uniqueLogoUrls = new Set<string>();
  for (const weekday of weekdays) {
    for (const group of weekday.entries) {
      if (group.type === "anime") {
        for (const entry of group.entries) {
          if (entry.logoUrl) {
            uniqueLogoUrls.add(entry.logoUrl);
          }
        }
      }
    }
  }

  let maxLogoWidth = 0;
  for (const url of uniqueLogoUrls) {
    const logo = await getOrDownloadLogo(url, maxLogoHeight);
    if (logo && logo.width > maxLogoWidth) {
      maxLogoWidth = logo.width;
    }
  }
  theme.card.logoBoxSize = maxLogoWidth > 0 ? maxLogoWidth : 0;

  // --- Pre-calculate minimum width based on text ---
  const minWidthCanvas = createCanvas(2000, 200);
  const minCtx = minWidthCanvas.getContext("2d");
  const minWidth = await calculateMinCanvasWidth(weekdays, minCtx);
  const { background } = theme.canvas;

  // --- Load banner and calculate banner height for schedule width ---
  const bannerImage = await loadImage(BANNER_PATH);
  let scheduleWidth = Math.max(
    theme.canvas.width,
    minWidth,
    MIN_SCHEDULE_WIDTH,
  );
  let bannerScale = scheduleWidth / bannerImage.width;
  const bannerDrawWidth = scheduleWidth;
  const bannerDrawHeight = Math.round(bannerImage.height * bannerScale);

  // --- Calculate week range bar height ---
  const weekBarHeight = theme.weekBar.height;
  const weekRange = getWeekRangeString(weekdays);

  // Footer lines and height
  const footerLines = footerText
    .split("|")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const footerHeightPx =
    footerLines.length * theme.footer.heightPerLine + theme.footer.gap * 2;

  // --- Calculate total height and heights per day ---
  let totalHeight = bannerDrawHeight + weekBarHeight;
  const dayBoxHeights: number[] = [];
  type CardGroup = {
    entries: Array<{ time: string; title: string; description: string }>;
    platforms: number[];
    logoUrl?: string;
    isEmptyCard?: boolean;
  };
  const dayCardEntries: Array<CardGroup[]> = [];

  for (const weekday of weekdays) {
    let cardGroups: CardGroup[] = [];
    for (const timeGroup of weekday.entries) {
      switch (timeGroup.type) {
        case "anime":
          for (const group of Object.values(
            _.groupBy(timeGroup.entries, "animeId"),
          )) {
            const firstEntry = group[0];
            if (group.length === 1) {
              const entry = firstEntry;
              cardGroups.push({
                entries: [
                  {
                    time: formatTimeBST(timeGroup.date, timeGroup.time),
                    title:
                      entry.shortTitle ||
                      entry.titleEnglish ||
                      entry.titleRomaji ||
                      entry.titleNative,
                    description: episodesToRanges(entry.episodes),
                  },
                ],
                platforms: entry.platformIds,
                logoUrl: entry.logoUrl || undefined,
              });
            } else {
              cardGroups.push({
                entries: group.map((e) => ({
                  time: formatTimeBST(timeGroup.date, timeGroup.time),
                  title:
                    e.shortTitle ||
                    e.titleEnglish ||
                    e.titleRomaji ||
                    e.titleNative,
                  description: episodesToRanges(e.episodes),
                })),
                platforms: firstEntry.platformIds,
                logoUrl: firstEntry.logoUrl || undefined,
              });
            }
          }
          break;
        case "misc":
          for (const entry of timeGroup.entries) {
            cardGroups.push({
              entries: [
                {
                  time: formatTimeBST(timeGroup.date, timeGroup.time),
                  title: entry.title,
                  description: entry.description || "",
                },
              ],
              platforms: entry.platformIds,
              logoUrl: undefined,
            });
          }
          break;
      }
    }

    // Insert empty card if no entries for this weekday
    if (cardGroups.length === 0) {
      cardGroups.push({
        entries: [{ time: "", title: "", description: "" }],
        platforms: [],
        logoUrl: undefined,
        isEmptyCard: true,
      });
    }
    dayCardEntries.push(cardGroups);

    let boxHeight = 0;
    for (const group of cardGroups) {
      let logicalHeight = cardHeight;
      if (group.entries.length > 1) {
        logicalHeight =
          cardHeight +
          (theme.card.titleFontSize + theme.card.rowGap) *
            (group.entries.length - 1);
      }
      const actualCardHeight = Math.max(
        logicalHeight,
        theme.card.logoBoxHeight,
      );
      boxHeight += actualCardHeight + cardGap;
    }
    if (boxHeight) boxHeight -= cardGap;
    dayBoxHeights.push(boxHeight);
    totalHeight += boxHeight + cardGap;
  }
  totalHeight += footerHeightPx;

  // --- Draw ---
  const canvas = createCanvas(scheduleWidth, totalHeight + theme.padding * 2);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, scheduleWidth, totalHeight + theme.padding * 2);

  // Draw banner at the top
  ctx.drawImage(bannerImage, 0, 0, bannerDrawWidth, bannerDrawHeight);

  // Draw week range bar
  ctx.save();
  ctx.fillStyle = theme.weekBar.background;
  ctx.fillRect(0, bannerDrawHeight, scheduleWidth, weekBarHeight);
  ctx.font = theme.weekBar.font;
  ctx.fillStyle = theme.weekBar.textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    weekRange,
    scheduleWidth / 2,
    bannerDrawHeight + weekBarHeight / 2,
  );
  ctx.restore();

  let y = bannerDrawHeight + weekBarHeight + theme.padding;
  for (let i = 0; i < weekdays.length; i++) {
    const weekday = weekdays[i];
    const cardGroups = dayCardEntries[i];
    const boxHeight = dayBoxHeights[i];

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(paddingX + cardRadius + theme.padding, y);
    ctx.lineTo(paddingX + weekdayBoxWidth - cardRadius + theme.padding, y);
    ctx.quadraticCurveTo(
      paddingX + weekdayBoxWidth + theme.padding,
      y,
      paddingX + weekdayBoxWidth + theme.padding,
      y + cardRadius,
    );
    ctx.lineTo(
      paddingX + weekdayBoxWidth + theme.padding,
      y + boxHeight - cardRadius,
    );
    ctx.quadraticCurveTo(
      paddingX + weekdayBoxWidth + theme.padding,
      y + boxHeight,
      paddingX + weekdayBoxWidth - cardRadius + theme.padding,
      y + boxHeight,
    );
    ctx.lineTo(paddingX + cardRadius + theme.padding, y + boxHeight);
    ctx.quadraticCurveTo(
      paddingX + theme.padding,
      y + boxHeight,
      paddingX + theme.padding,
      y + boxHeight - cardRadius,
    );
    ctx.lineTo(paddingX + theme.padding, y + cardRadius);
    ctx.quadraticCurveTo(
      paddingX + theme.padding,
      y,
      paddingX + cardRadius + theme.padding,
      y,
    );
    ctx.closePath();
    ctx.fillStyle = theme.header.background;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.font = theme.header.font;
    ctx.fillStyle = theme.header.textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const d = parseISO(weekday.date);
    const label = format(d, "eee");
    ctx.fillText(
      label,
      paddingX + weekdayBoxWidth / 2 + theme.padding,
      y + boxHeight / 2,
    );
    ctx.restore();

    let cardY = y;
    for (const group of cardGroups) {
      if (group.entries.length === 0) continue;

      let logicalHeight = cardHeight;
      if (group.entries.length > 1) {
        logicalHeight =
          cardHeight +
          (theme.card.titleFontSize + theme.card.rowGap) *
            (group.entries.length - 1);
      }
      const actualCardHeight = Math.max(
        logicalHeight,
        theme.card.logoBoxHeight,
      );

      await drawCardWithTime(
        ctx,
        paddingX + weekdayBoxWidth + columnGap + theme.padding,
        cardY,
        scheduleWidth -
          paddingX * 2 -
          weekdayBoxWidth -
          columnGap -
          theme.padding * 2,
        actualCardHeight,
        cardRadius,
        group.entries,
        group.platforms,
        theme.timeBar.iconSize,
        theme.platform.gap,
        cardHeight,
        true,
        group.logoUrl,
        group.isEmptyCard,
      );
      cardY += actualCardHeight + cardGap;
    }
    y += boxHeight + cardGap;
  }

  // Footer rounded rectangle
  if (footerLines.length > 0) {
    const footerBoxWidth =
      scheduleWidth - theme.padding * 2 - theme.footer.paddingX * 2;
    ctx.save();
    ctx.beginPath();
    roundRectCustom(
      ctx,
      theme.padding + theme.footer.paddingX,
      y,
      footerBoxWidth,
      footerHeightPx,
      theme.footer.radius,
      true,
    );
    ctx.fillStyle = theme.footer.background;
    ctx.fill();
    ctx.restore();

    let footerLineY = y + theme.footer.gap + theme.footer.heightPerLine / 2;
    ctx.font = theme.footer.font;
    ctx.fillStyle = theme.footer.textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let line of footerLines) {
      ctx.fillText(
        line,
        theme.padding + theme.footer.paddingX + 8,
        footerLineY,
      );
      footerLineY += theme.footer.heightPerLine;
    }
  }

  return canvas.toBuffer();
}

export const data = new SlashCommandBuilder()
  .setName("schedule_image")
  .setDescription("Get weekly anime schedule as a single image card")
  .addIntegerOption((option) =>
    option
      .setName("year")
      .setDescription("Year of the schedule")
      .setRequired(true),
  )
  .addIntegerOption((option) =>
    option
      .setName("week")
      .setDescription("Week number of the year (1-53)")
      .setRequired(true),
  )
  .addStringOption((option) =>
    option
      .setName("footer")
      .setDescription(
        "Optional footer text to include at the bottom of the image",
      )
      .setRequired(false),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const week = interaction.options.getInteger("week");
  const year = interaction.options.getInteger("year");
  const footerText = interaction.options.getString("footer") || "";

  const scheduleUrl = `${process.env.API_URL!}/api/schedule/${year}${week < 10 ? "0" + week : week}`;
  const scheduleRes = await fetch(scheduleUrl);

  if (!scheduleRes.ok) {
    await interaction.reply({
      content: "No schedule entries found for this week.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const scheduleJson = (await scheduleRes.json()) as Schedule;
  const weekdays = groupScheduleByWeek(scheduleJson);

  await interaction.deferReply();
  const imgBuffer = await drawFullScheduleImage(weekdays, footerText);
  const attachment = new AttachmentBuilder(imgBuffer, { name: `schedule.png` });

  await interaction.editReply({ files: [attachment] });
}
