import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import type { ReportPayload } from "./types.js";
import "./styles.css";

const container = document.getElementById("root");
const dataNode = document.getElementById("reporadio-data");

if (container && dataNode?.textContent) {
  try {
    const payload = JSON.parse(dataNode.textContent) as ReportPayload;
    if (!payload.report || !Array.isArray(payload.report.narrative?.chapters)) {
      throw new Error("Unexpected report payload");
    }
    createRoot(container).render(<App payload={payload} />);
  } catch (error) {
    container.textContent = "";
    const fallback = document.createElement("main");
    fallback.className = "noscript";
    const title = document.createElement("h1");
    title.textContent = "RepoRadio · 仓库电台";
    const message = document.createElement("p");
    message.textContent = "报告数据没有成功载入。请重新运行 reporadio 生成这份纪录片。";
    fallback.append(title, message);
    container.append(fallback);
    console.error(error);
  }
}
