import { CanvasRenderingContext2D, createCanvas, loadImage, registerFont } from 'canvas';
import { format, parseISO } from 'date-fns';
import { SlashCommandBuilder, AttachmentBuilder, MessageFlags, ChatInputCommandInteraction } from 'discord.js';
import _ from 'lodash';
import { groupScheduleByWeek } from '../util/schedule/group.ts';
import type { Schedule, GroupedScheduleWeek } from '../util/schedule/types.ts';
import dotenv from 'dotenv';

dotenv.config();

// Font registration (ensure correct path)
registerFont('assets/fonts/MPLUS2-Bold.ttf', { family: 'M PLUS 2', weight: 'bold' });

// --- THEME CONFIGURATION ---
const theme = {
  card: {
    height: 44,
    radius: 18,
    gap: 10,
    paddingX: 26,
    background: '#232323',
    shadowColor: 'rgba(0,0,0,0.16)',
    shadowBlur: 12,
    rowGap: 4,
    titleFontSize: 22,
    titleOffset: -6,
    descriptionFontSize: 22,
    titleColor: '#EAEAEA',
    descriptionColor: '#CACACA',
    descriptionOffset: -6,
    iconOffset: 32,
    iconPadding: 6,
    iconBg: '#EAEAEA',
    iconShadow: {
      color: "rgba(0,0,0,0.10)",
      blur: 4
    },
    fontFamily: '"M PLUS 2", "Open Sans", "Inter", Sans',
    titleFont: (weight = "bold") => `${weight} 22px "M PLUS 2", "Open Sans", "Inter", Sans`,
    descriptionFont: (weight = "normal") => `${weight} 22px "M PLUS 2", "Open Sans", "Inter", Sans`
  },
  header: {
    height: 52,
    background: '#FFD700',
    textColor: '#151515',
    font: 'bold 32px "M PLUS 2", "Open Sans", "Inter", Sans'
  },
  timeBar: {
    height: 36,
    background: '#313131',
    font: 'bold 20px "M PLUS 2", "Open Sans", "Inter", Sans',
    color: '#EAEAEA',
    iconSize: 24,
    gap: 10
  },
  canvas: {
    width: 900,
    background: '#151515'
  },
  footer: {
    font: 'bold 22px "M PLUS 2", "Open Sans", "Inter", Sans',
    heightPerLine: 26,
    background: '#FFD700',
    textColor: '#151515',
    paddingY: 4
  },
  platform: {
    gap: 10
  },
  clockIcon: {
    background: '#EAEAEA',
    handColor: '#151515',
    lineWidth: 3
  }
};

// --- PLATFORM ID TO NAME MAPPING ---
const platformIdMap = new Map([
  [1, "patreon"],
  [2, "youtube"],
  [3, "youtube"],
  [4, "twitch"]
]);

// --- PLATFORM ICONS ---
async function getPlatformIcon(platformName: string) {
  const name = (platformName || '').toLowerCase();
  if (name === "youtube") {
    return await loadImage(Buffer.from(
      `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#FF0000" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"/><path fill="#fff" d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>`
    ));
  }
  if (name === "patreon") {
    return await loadImage(Buffer.from(
      `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#000000" d="M22.957 7.21c-.004-3.064-2.391-5.576-5.191-6.482-3.478-1.125-8.064-.962-11.384.604C2.357 3.231 1.093 7.391 1.046 11.54c-.039 3.411.302 12.396 5.369 12.46 3.765.047 4.326-4.804 6.068-7.141 1.24-1.662 2.836-2.132 4.801-2.618 3.376-.836 5.678-3.501 5.673-7.031Z"/></svg>`
    ));
  }
  if (name === "twitch") {
    return await loadImage(Buffer.from(
      `<svg width="24" height="24" viewBox="0 0 24 24"><path fill="#9147FF" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>`
    ));
  }
  return undefined;
}

// --- FORMAT TIME ---
function formatTimeUTC(dateStr: string, timeStr: string) {
  if (!dateStr || !timeStr) return 'Time TBA';
  const dateObj = new Date(`${dateStr}T${timeStr}Z`);
  const utc = `${String(dateObj.getUTCHours()).padStart(2, '0')}:${String(dateObj.getUTCMinutes()).padStart(2, '0')} UTC`;
  const cestHour = (dateObj.getUTCHours() + 2) % 24;
  const cest = `${String(cestHour).padStart(2, '0')}:${String(dateObj.getUTCMinutes()).padStart(2, '0')} CEST`;
  return `${utc} (${cest})`;
}

// --- DRAW CLOCK ICON ---
function drawClockIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number = theme.timeBar.iconSize) {
  const { background, handColor, lineWidth } = theme.clockIcon;
  ctx.save();
  ctx.translate(x, y);

  // Draw face
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI);
  ctx.fillStyle = background;
  ctx.fill();

  // Draw hour hand
  ctx.beginPath();
  ctx.moveTo(size / 2, size / 2);
  ctx.lineTo(size / 2, size / 2 - size / 4);
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = handColor;
  ctx.stroke();

  // Draw minute hand
  ctx.beginPath();
  ctx.moveTo(size / 2, size / 2);
  ctx.lineTo(size / 2 + size / 5, size / 2);
  ctx.stroke();

  ctx.restore();
}

// --- DRAW SCHEDULE IMAGE ---
export async function drawFullScheduleImage(weekdays: GroupedScheduleWeek, footerText: string) {
  // --- Calculate image height accurately ---
  let totalHeight = 0;
  const { width, background } = theme.canvas;
  const { height: headerHeight } = theme.header;
  const { height: timeBarHeight, iconSize: timeBarIconSize, gap: timeGap } = theme.timeBar;
  const { height: cardHeight, gap: cardGap, paddingX } = theme.card;
  const footerLines = footerText.split('|').map(s => s.trim()).filter(s => s.length > 0);
  const footerHeight = footerLines.length * theme.footer.heightPerLine;

  totalHeight += footerHeight;
  for (const weekday of weekdays) {
    totalHeight += headerHeight + timeGap;
    for (const timeGroup of weekday.entries) {
      totalHeight += timeBarHeight + timeGap;
      switch (timeGroup.type) {
        case 'anime':
          for (const entries of Object.values(_.groupBy(timeGroup.entries, 'animeId'))) {
            if (entries.length === 1) {
              totalHeight += cardHeight + cardGap;
            } else {
              totalHeight += cardHeight + cardGap + (theme.card.titleFontSize + theme.card.rowGap) * (entries.length - 1);
            }
          }
          break;
        case 'misc':
          totalHeight += timeGroup.entries.length * (cardHeight + cardGap);
      }
    }
  }

  const canvas = createCanvas(width, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, totalHeight);

  let y = 0;
  for (const weekday of weekdays) {
    // Header
    ctx.fillStyle = theme.header.background;
    ctx.fillRect(0, y, width, headerHeight);

    ctx.font = theme.header.font;
    ctx.fillStyle = theme.header.textColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const weekdayText = format(parseISO(weekday.date), 'eeee (MMM d)');
    ctx.fillText(weekdayText, paddingX, y + headerHeight / 2);
    y += headerHeight + timeGap;

    for (const timeGroup of weekday.entries) {
      ctx.fillStyle = theme.timeBar.background;
      ctx.fillRect(paddingX, y, width - paddingX * 2, timeBarHeight);

      drawClockIcon(ctx, paddingX + 10, y + (timeBarHeight - timeBarIconSize) / 2, timeBarIconSize);
      ctx.font = theme.timeBar.font;
      ctx.fillStyle = theme.timeBar.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatTimeUTC(timeGroup.date, timeGroup.time), paddingX + 10 + timeBarIconSize + 10, y + timeBarHeight / 2);

      y += timeBarHeight + timeGap;

      switch (timeGroup.type) {
        case "anime":
          for (const entries of Object.values(_.groupBy(timeGroup.entries, 'animeId'))) {
            if (entries.length === 1) {
              const entry = entries[0];
              await drawCard(
                ctx, paddingX, y, width - paddingX * 2, cardHeight, theme.card.radius,
                {
                  title: entry.titleEnglish || entry.titleRomaji || entry.titleNative,
                  description: entry.episodes.join(', '),
                },
                entry.platformIds,
                theme.timeBar.iconSize,
                theme.platform.gap,
                cardHeight,
              );
              y += cardHeight + cardGap;
            } else {
              await drawCard(
                ctx, paddingX, y, width - paddingX * 2, cardHeight, theme.card.radius,
                entries.map(e => ({
                  title: e.titleEnglish || e.titleRomaji || e.titleNative,
                  description: e.episodes.join(', '),
                })),
                entries[0].platformIds,
                theme.timeBar.iconSize,
                theme.platform.gap,
                cardHeight,
              );
              y += cardHeight + cardGap + (theme.card.titleFontSize + theme.card.rowGap) * (entries.length - 1);
            }
          }
          break;
        case 'misc':
          for (const entry of timeGroup.entries) {
            await drawCard(
              ctx, paddingX, y, width - paddingX * 2, cardHeight, theme.card.radius,
              {
                title: entry.title,
                description: entry.description || '',
              },
              entry.platformIds,
              theme.timeBar.iconSize,
              theme.platform.gap,
              cardHeight,
            );
            y += cardHeight + cardGap;
          }
          break;
      }
    }
  }

  if (footerLines.length > 0) {
    ctx.fillStyle = theme.footer.background;
    ctx.fillRect(0, y, width, footerLines.length * theme.footer.heightPerLine);
    for (let line of footerLines) {
      ctx.font = theme.footer.font;
      ctx.fillStyle = theme.footer.textColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(line, paddingX, y - theme.footer.paddingY);
      y += theme.footer.heightPerLine;
    }
  }
  return canvas.toBuffer();
}

// --- DRAW CARD ---
async function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  data: { title: string, description: string } | Array<{ title: string, description: string }>,
  platforms: Array<number>,
  iconSize: number,
  platformGap: number,
  cardHeight: number,
  rounded: boolean = true
) {
  const {
    background, shadowColor, shadowBlur, rowGap, titleFontSize, descriptionFontSize, titleColor, descriptionColor,
    iconOffset, iconPadding, iconShadow, fontFamily, titleFont, descriptionFont, iconBg, descriptionOffset, titleOffset
  } = theme.card;

  const dataArr = Array.isArray(data) ? data : [data];
  let actualHeight = height;
  if (dataArr.length > 1) {
    actualHeight = cardHeight + (titleFontSize + rowGap) * (dataArr.length - 1);
  }

  // Card background
  ctx.save();
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = shadowBlur;
  roundRectCustom(ctx, x, y, width, actualHeight, radius, rounded);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.restore();

  // For measuring
  ctx.font = titleFont("bold");
  const titleHeights = dataArr.map(d => {
    const metrics = ctx.measureText(d.title);
    return (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) || titleFontSize;
  });

  const rowHeight = Math.max(...titleHeights, titleFontSize);
  const totalBlockHeight = dataArr.length * rowHeight + (dataArr.length - 1) * rowGap;
  let blockY = y + Math.round((actualHeight - totalBlockHeight) / 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  let platformOffsetY = 0;
  for (let i = 0; i < dataArr.length; i++) {
    const d = dataArr[i];
    ctx.font = titleFont("bold");
    ctx.fillStyle = titleColor;
    ctx.fillText(d.title, x + 24, blockY + titleOffset);

    if (d.description) {
      ctx.font = descriptionFont("bold");
      ctx.fillStyle = descriptionColor;
      const epX = x + 24 + ctx.measureText(d.title).width + 12;
      ctx.fillText(`(${d.description})`, epX, blockY + descriptionOffset);
    }

    blockY += rowHeight + rowGap;
    platformOffsetY += (rowHeight + rowGap) / 2;
  }
  platformOffsetY -= (rowHeight + rowGap) / 2;

  // --- Platform icons with connected white rounded background if multiple ---
  const sortedPlatforms = platforms.map(id => platformIdMap.get(id)).sort();

  let iconX = x + width - iconOffset - iconSize;
  const iconY = y + (actualHeight - iconSize) / 2 + platformOffsetY + (dataArr.length > 1 ? -(titleFontSize + rowGap) / 2 : 0);
  const bgPad = iconPadding;
  const bgRadius = (iconSize + bgPad * 2) / 2;
  const totalIcons = sortedPlatforms.length;

  if (totalIcons > 1) {
    const boxWidth = totalIcons * iconSize + (totalIcons - 1) * platformGap + bgPad * 2;
    const boxHeight = iconSize + bgPad * 2;
    const boxX = iconX - ((totalIcons - 1) * (iconSize + platformGap)) - bgPad;
    const boxY = iconY - bgPad;

    ctx.save();
    ctx.beginPath();
    const r = bgRadius;
    ctx.moveTo(boxX + r, boxY);
    ctx.lineTo(boxX + boxWidth - r, boxY);
    ctx.quadraticCurveTo(boxX + boxWidth, boxY, boxX + boxWidth, boxY + r);
    ctx.lineTo(boxX + boxWidth, boxY + boxHeight - r);
    ctx.quadraticCurveTo(boxX + boxWidth, boxY + boxHeight, boxX + boxWidth - r, boxY + boxHeight);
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

    // Draw icons on top
    let currX = boxX + bgPad;
    for (let i = 0; i < sortedPlatforms.length; i++) {
      const icon = await getPlatformIcon(sortedPlatforms[i]);
      if (icon) {
        ctx.drawImage(icon, currX, iconY, iconSize, iconSize);
      }
      currX += iconSize + platformGap;
    }
  } else if (totalIcons === 1) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(iconX + iconSize / 2, iconY + iconSize / 2, bgRadius, 0, 2 * Math.PI, false);
    ctx.fillStyle = iconBg;
    ctx.shadowColor = iconShadow.color;
    ctx.shadowBlur = iconShadow.blur;
    ctx.fill();
    ctx.restore();

    const icon = await getPlatformIcon(sortedPlatforms[0]);
    if (icon) {
      ctx.drawImage(icon, iconX, iconY, iconSize, iconSize);
    }
  }
}

// Helper for custom rounded corners
function roundRectCustom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  rouneded: boolean = true
) {
  ctx.beginPath();
  if (rouneded) {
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

// --- DISCORD COMMAND ---
export const data = new SlashCommandBuilder()
  .setName('schedule_image')
  .setDescription('Get weekly anime schedule as a single image card')
  .addIntegerOption(option =>
    option
      .setName('year')
      .setDescription('Year of the schedule')
      .setRequired(true)
  )
  .addIntegerOption(option =>
    option
      .setName('week')
      .setDescription('Week number of the year (1-53)')
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName('footer')
      .setDescription('Optional footer text to include at the bottom of the image')
      .setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const week = interaction.options.getInteger('week');
  const year = interaction.options.getInteger('year');
  const footerText = interaction.options.getString('footer') || '';

  const scheduleUrl = `${process.env.API_URL!}/api/schedule/${year}${week < 10 ? '0' + week : week}`;
  const scheduleRes = await fetch(scheduleUrl);

  if (!scheduleRes.ok) {
    await interaction.reply({ content: 'No schedule entries found for this week.', flags: MessageFlags.Ephemeral });
    return;
  }

  const scheduleJson = await scheduleRes.json() as Schedule;
  const weekdays = groupScheduleByWeek(scheduleJson);

  const imgBuffer = await drawFullScheduleImage(weekdays, footerText);
  const attachment = new AttachmentBuilder(imgBuffer, { name: `schedule.png` });

  await interaction.reply({ files: [attachment] });
}
