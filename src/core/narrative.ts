import { formatAgePhrase, formatSpokenDuration } from "./time.js";
import type { Narrative, NarrativeChapter, RepoReport } from "./types.js";

type NarrativeInput = Pick<
  RepoReport,
  | "repo"
  | "initialCommit"
  | "highlights"
  | "timeline"
  | "rhythms"
  | "cast"
  | "languages"
  | "hotspots"
  | "couplings"
  | "composition"
  | "motifs"
  | "observations"
>;

const UNIT_PHRASES: Record<string, string> = {
  hour: "小时",
  day: "一天",
  week: "一周",
  month: "月份",
  quarter: "季度",
};

const TYPE_GENRES: Record<string, string> = {
  feat: "一路向前的公路片",
  fix: "不断对焦的悬疑片",
  docs: "慢条斯理的说明散文",
  refactor: "灯火通明的装修纪实",
  test: "反复排练的推理片",
  chore: "藏在片尾的幕后花絮",
  perf: "和秒表赛跑的竞速片",
  style: "讲究构图的时装短片",
  build: "精密运转的工业纪录片",
  ci: "守在林立的质检片",
  revert: "允许重拍的实验电影",
  merge: "多线并进的群像剧",
  other: "自由生长的独立短片",
};

const TYPE_CODA: Record<string, string> = {
  feat: "新的功能不断把镜头推向更远的地方，故事还在向外生长。",
  fix: "每一次修补都在追问上一幕哪里不对，直到画面重新对上焦。",
  docs: "它花了很多时间解释自己，让后来的人能看懂每一句台词。",
  refactor: "它不停拆掉布景再重新搭好，观众看到的变化不多，幕后却灯火通明。",
  test: "它反复排练同一场戏，只为在关键时刻不出错。",
  chore: "很多镜头未必被观众记住，但没有它们，这部片子就转不起来。",
  perf: "它总在掐着秒表重拍同一条镜头，只为让下一次播放更顺畅。",
  style: "它在意每一帧的排版与光线，哪怕故事并没有改变。",
  build: "它一遍遍校准机器，让每一次打包都像准点发出的节目。",
  ci: "它把质检员请进片场，在灯光亮起之前先检查每一卷胶片。",
  revert: "它并不害怕喊停重来，有些镜头只有在撤回之后才看得清楚。",
  merge: "许多条故事线被剪进同一卷胶片，分歧最终变成了新的画面。",
  other: "很多镜头未必有醒目的标题，但它们一起撑起了整部片子。",
};

interface DraftChapter extends Omit<NarrativeChapter, "estimatedSeconds" | "estimatedLabel" | "number" | "label"> {
  number: string;
  label: string;
}

export function buildNarrative(input: NarrativeInput): Narrative {
  const { repo, initialCommit, timeline, rhythms, cast, languages, hotspots, couplings, composition } = input;
  const commits = repo.commitsAnalyzed;
  const top = cast.top[0];
  const second = cast.top[1];
  const third = cast.top[2];
  const genre = chooseGenre(input);
  const firstName = top?.name ?? initialCommit.author;
  const durationMs = Math.max(0, new Date(repo.lastCommitAt).getTime() - new Date(repo.firstCommitAt).getTime());
  const agePhrase = formatAgePhrase(durationMs);

  // ---- Opening ----------------------------------------------------------
  const opening: string[] = ["这里是 RepoRadio，仓库电台。"];
  opening.push(
    `${repo.firstDateLabel}，${initialCommit.author} 按下第一次录音键，提交信息写着：“${quoteSubject(initialCommit.subject)}”。`,
  );
  const scopeSentence = repo.truncated
    ? `本次剪辑扫描了最近 ${fmt(commits)} 次提交，它们来自全部 ${fmt(repo.totalCommits)} 次提交中的最后一段。`
    : `本次剪辑完整读完了全部 ${fmt(commits)} 次提交。`;
  const ageGap = agePhrase.startsWith("不到") ? "" : " ";
  opening.push(
    `${scopeSentence}从第一帧到最后一帧，时间走了${ageGap}${agePhrase}，${fmt(commits)} 次提交落在 ${fmt(repo.activeDays)} 个有记录的日子里。`,
  );
  if (cast.totalAuthors === 1) {
    opening.push(`这段旅程目前只有一个声音，来自 ${firstName}。一个人的频道，也值得被认真记录。`);
  } else {
    opening.push(`${cast.totalAuthors} 位作者陆续走进这间录音棚，把自己的名字写进同一卷胶片。`);
  }
  opening.push(`先记住这个坐标：${repo.headShort}。所有故事，都是从一串哈希开始的。`);

  // ---- Rhythm -----------------------------------------------------------
  const rhythm: string[] = [];
  if (commits === 1) {
    rhythm.push("先看时间轴。目前这里只有一次提交，时间线短得像一张刚洗出来的底片。");
    rhythm.push(
      `这次提交写下 ${fmt(repo.insertions)} 行，删去 ${fmt(repo.deletions)} 行，触碰了 ${fmt(repo.trackedFiles)} 个文件。`,
    );
    rhythm.push("单日、单小时、单文件，所有纪录都由同一帧保持。先别急着下结论，等第二次提交响起，时间的形状才会慢慢出现。");
  } else {
    rhythm.push(
      `先看时间轴。${fmt(commits)} 次提交一共写下 ${fmt(repo.insertions)} 行，也删去 ${fmt(repo.deletions)} 行。`,
    );
    const peak = timeline.buckets.find((bucket) => bucket.key === timeline.peakKey);
    if (peak) {
      if (timeline.peakCommits <= 1) {
        rhythm.push(`每一个时段都不算拥挤，最忙的${UNIT_PHRASES[timeline.unit] ?? "一格时间"}是 ${peak.fullLabel}，也只有一次提交。`);
      } else {
        rhythm.push(
          `最密集的${UNIT_PHRASES[timeline.unit] ?? "一格时间"}是 ${peak.fullLabel}，一口气录下 ${fmt(peak.commits)} 次提交。`,
        );
      }
    }
    if (timeline.busiestDay && timeline.unit !== "day") {
      rhythm.push(`单日最高纪录出现在 ${timeline.busiestDay.label}，一天之内提交了 ${fmt(timeline.busiestDay.commits)} 次。`);
    }
    if (rhythms.longestGapDays >= 2) {
      rhythm.push(
        `最长的静默从 ${rhythms.longestGapFromLabel}延续到 ${rhythms.longestGapToLabel}，大约 ${fmtDecimal(rhythms.longestGapDays)} 天。频道没有关，只是在等下一次发射。`,
      );
    } else {
      rhythm.push("镜头之间没有超过两天的空白，这个频道的节奏相当连贯。");
    }
    rhythm.push(
      `把时区拨回作者本地时间，${rhythms.peakWeekdayLabel} ${padHour(rhythms.peakHour)}:00 是最常亮起红灯的时段，共收到 ${fmt(rhythms.peakHourCommits)} 次提交。`,
    );
  }

  // ---- Cast -------------------------------------------------------------
  const castLines: string[] = [];
  if (cast.totalAuthors === 1 && top) {
    castLines.push(`片尾字幕开始滚动，这部片子暂时只有一个名字：${top.name}。`);
    castLines.push(
      `${fmt(top.commits)} 次提交、${fmt(top.insertions)} 行写入、${fmt(top.deletions)} 行删去，全部出自同一双手。`,
    );
    castLines.push("独立是一种自由，也意味着这台电台的每一盘磁带都要自己保管。");
    castLines.push("如果以后有新名字出现，请记得，那会是这个故事第一次出现对白。");
  } else if (top) {
    castLines.push(`片尾字幕开始滚动，最先出现的是 ${top.name}：${fmt(top.commits)} 次提交，占全片的 ${pct(top.share)}。`);
    if (second) {
      const thirdText = third ? `，${third.name} 以 ${fmt(third.commits)} 次跟上` : "";
      castLines.push(`紧随其后的是 ${second.name}，带来 ${fmt(second.commits)} 次提交${thirdText}。`);
    }
    castLines.push(
      `统计告诉我们，只需要 ${cast.busFactor} 位作者，就能覆盖一半的提交，合计贡献了 ${pct(cast.busFactorShare)} 的镜头。`,
    );
    if (cast.busFactor === 1) {
      castLines.push("这既是高产，也是一条单点线索：如果主麦暂时离席，频道可能会安静很久。");
    } else if (cast.busFactor <= Math.max(2, Math.ceil(Math.sqrt(cast.totalAuthors)))) {
      castLines.push("名单的分布相对集中，核心值机员的名字值得被记住。");
    } else {
      castLines.push("值机名单相当分散，仓库的记忆没有只放在一个抽屉里。");
    }
    if (cast.passersby > 0) {
      castLines.push(
        `另外，有 ${fmt(cast.passersby)} 位作者只出现过一次，像片尾一闪而过的特别鸣谢，也真实地改变了这部电影。`,
      );
    } else {
      castLines.push("所有作者都不止一次回来，像是这支队伍的常驻班底。");
    }
  } else {
    castLines.push("片尾名单暂时空白，提交记录里没有留下作者名字。");
  }

  // ---- Terrain ----------------------------------------------------------
  const terrain: string[] = [];
  if (languages.length > 0 && languages[0] && languages[0].bytes > 0) {
    const topLanguages = languages.filter((item) => item.bytes > 0).slice(0, 3);
    const listed = topLanguages.map((item) => `${item.name}（${pct(item.share)}）`);
    terrain.push(`把当前版本摊开成一张地图，占面积最大的是 ${joinWithAnd(listed)}。`);
    const leadLanguage = topLanguages[0]!;
    const secondLanguage = topLanguages[1];
    if (topLanguages.length === 1) {
      terrain.push(`${leadLanguage.name} 几乎铺满了整张地图，是这里最醒目的地貌。`);
    } else if (secondLanguage && leadLanguage.share >= 0.8) {
      terrain.push(`${leadLanguage.name} 几乎铺满了整张地图，${secondLanguage.name} 只在边缘留下窄窄的一条注脚。`);
    } else if (secondLanguage && leadLanguage.share - secondLanguage.share < 0.12) {
      terrain.push(`${leadLanguage.name} 与 ${secondLanguage.name} 旗鼓相当，共同撑起了画面的主色，其余语言散落在边缘。`);
    } else if (secondLanguage) {
      terrain.push(`${leadLanguage.name} 铺开最宽的主色，${secondLanguage.name} 在边缘接续，其余语言像零星的路标。`);
    }
  } else {
    terrain.push("当前版本树里没有可读取的文件大小，镜头只好转向改动本身。");
  }
  const hot = hotspots[0];
  if (hot) {
    terrain.push(
      `改动最密集的角落是 ${spokenPath(hot.path)}：被 ${fmt(hot.touches)} 次提交触碰，写入 ${fmt(hot.insertions)} 行，删去 ${fmt(hot.deletions)} 行。`,
    );
    if (hotspots[1]) {
      terrain.push(`${spokenPath(hotspots[1].path)} 是第二热区，两处合计占据了本片最多的剪辑时间。`);
    }
  } else {
    terrain.push("没有文件留下改动行数，地图上还看不到明显的热区。");
  }
  const couple = couplings[0];
  if (couple) {
    terrain.push(
      `还有一条暗线：${spokenPath(couple.files[0])} 与 ${spokenPath(couple.files[1])} 在 ${fmt(couple.together)} 次提交里同时出现。`,
    );
    terrain.push("它们像一对总被一起点名的搭档，改动其中一个，往往也会牵动另一个。");
  } else if (commits < 5) {
    terrain.push("样本还少，暂时看不出文件之间的固定搭档；每一次改动都更像独立的短镜头。");
  } else {
    terrain.push("到目前为止，还没有哪两个文件稳定地一起出现；改动更像各自独立的短镜头。");
  }

  // ---- Epilogue ---------------------------------------------------------
  const epilogue: string[] = [];
  const typeTop = composition[0];
  const typeSecond = composition[1];
  if (typeTop) {
    const secondText = typeSecond ? `，${typeSecond.label}类以 ${fmt(typeSecond.count)} 次紧随其后` : "";
    epilogue.push(`翻到片尾的统计页：${typeTop.label}类提交以 ${fmt(typeTop.count)} 次、${pct(typeTop.share)} 占据首位${secondText}。`);
  }
  if (commits === 1) {
    epilogue.push("如果一定要给这部片子归类，它目前是一部刚刚开机的花絮。");
    epilogue.push("一帧画面还看不出整部电影的类型，但所有长片，都是从这一帧开始的。");
  } else {
    epilogue.push(`如果一定要给这部片子归类，它更像一部${genre}。`);
    epilogue.push(TYPE_CODA[typeTop?.type ?? "other"] ?? TYPE_CODA.other!);
  }
  if (repo.tags.length > 0) {
    const latestTag = repo.tags[0]!;
    epilogue.push(
      `目前最新的标签是 ${latestTag.name}，像一枚盖在胶片盒上的邮戳；片尾列出了最近的 ${fmt(repo.tags.length)} 个标签。`,
    );
  } else {
    epilogue.push("仓库还没有贴上标签，片名仍然写着未完待续。");
  }
  epilogue.push(
    `数据截至 ${repo.lastDateLabel}，当前 HEAD 停在 ${repo.headShort}。${repo.name} 的故事先播到这里；下一次提交，就是下一集。`,
  );
  epilogue.push("这里是 RepoRadio，感谢收听。");

  const drafts: DraftChapter[] = [
    {
      id: "opening",
      number: "片头",
      label: "开场",
      title: "第一次按下录音键",
      deck: `从 ${repo.headShort} 出发`,
      sentences: opening,
    },
    {
      id: "rhythm",
      number: "01",
      label: "第一幕",
      title: "时间的形状",
      deck: `${timeline.unitLabel}归档，共 ${fmt(timeline.buckets.length)} 格时间`,
      sentences: rhythm,
    },
    {
      id: "cast",
      number: "02",
      label: "第二幕",
      title: "值机名单",
      deck: `${fmt(cast.totalAuthors)} 位作者，半场需要 ${fmt(cast.busFactor)} 人`,
      sentences: castLines,
    },
    {
      id: "terrain",
      number: "03",
      label: "第三幕",
      title: "代码地貌",
      deck: `${languages[0]?.name ?? "未识别语言"}领衔，${fmt(hotspots.length)} 处热区`,
      sentences: terrain,
    },
    {
      id: "epilogue",
      number: "终幕",
      label: "片尾",
      title: "未完待续",
      deck: `${genre}，数据截至 ${repo.lastDateLabel}`,
      sentences: epilogue,
    },
  ];

  let runtimeSeconds = 0;
  let wordCount = 0;
  const chapters: NarrativeChapter[] = drafts.map((draft) => {
    const text = draft.sentences.join("");
    const estimatedSeconds = draft.sentences.reduce((sum, sentence) => sum + estimateSentenceSeconds(sentence), 0);
    runtimeSeconds += estimatedSeconds;
    wordCount += Array.from(text.replace(/\s/g, "")).length;
    return {
      ...draft,
      estimatedSeconds: Math.max(1, Math.round(estimatedSeconds)),
      estimatedLabel: formatSpokenDuration(estimatedSeconds),
    };
  });
  runtimeSeconds = Math.round(runtimeSeconds);
  const runtimeLabel = formatSpokenDuration(runtimeSeconds);
  const spoken = formatSpokenDuration(runtimeSeconds);

  const logline = `由 ${firstName}${cast.totalAuthors > 1 ? ` 与另外 ${fmt(cast.totalAuthors - 1)} 位作者` : ""}共同播出，${fmt(commits)} 次提交，剪成五幕，${spoken}的离线首映。`;

  return {
    title: `《${repo.name}》仓库纪录片`,
    subtitle: `${fmt(repo.totalCommits)} 次提交，${fmt(cast.totalAuthors)} 位作者，一段从 ${repo.firstDateLabel} 开始的时间。`,
    logline,
    genre,
    runtimeSeconds,
    runtimeLabel,
    wordCount,
    chapters,
  };
}

function chooseGenre(input: NarrativeInput): string {
  const { repo, composition, cast } = input;
  if (repo.commitsAnalyzed === 1) return "刚开机的花絮";
  const top = composition[0];
  const second = composition[1];
  if (!top) return TYPE_GENRES.other!;
  if (second && top.share - second.share < 0.06 && top.share < 0.4 && cast.totalAuthors >= 4) {
    return "多线并进的群像剧";
  }
  return TYPE_GENRES[top.type] ?? TYPE_GENRES.other!;
}

function estimateSentenceSeconds(sentence: string): number {
  const cjk = (sentence.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latinWords = (sentence.match(/[A-Za-z0-9][A-Za-z0-9._/-]*/g) ?? []).length;
  const otherChars = Array.from(sentence).length - cjk;
  return Math.max(1.4, cjk / 4.5 + latinWords * 0.32 + otherChars * 0.025 + 0.35);
}

function quoteSubject(subject: string): string {
  const flat = subject.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= 72) return flat;
  return `${chars.slice(0, 72).join("")}…`;
}

function joinWithAnd(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return `${items[0]}和 ${items[1]}`;
  return `${items.slice(0, -1).join("、")}和 ${items[items.length - 1]}`;
}

function spokenPath(path: string): string {
  const chars = Array.from(path);
  if (chars.length <= 38) return path;
  const segments = path.split("/");
  if (segments.length <= 2) return `${chars.slice(0, 37).join("")}…`;
  return `…/${segments.slice(-2).join("/")}`;
}

function fmt(value: number): string {
  return value.toLocaleString("en-US");
}

function fmtDecimal(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function pct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

function padHour(hour: number): string {
  return String(hour).padStart(2, "0");
}
