// Astryx 테마: 벽에 걸린 일력. 흰 종이, 연한 민트색 벽, 일요일 빨강. styles.css 의 :root 값과 짝이다.
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

const BODY = 'Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

export const ilryeokTheme = defineTheme({
  name: "ilryeok",
  extends: neutralTheme,
  typography: {
    scale: { base: 16, ratio: 1.2 },
    body: { family: "Pretendard", fallbacks: BODY },
    heading: { family: "Do Hyeon", fallbacks: BODY },
  },
  tokens: {
    "--color-accent": ["#bd1f2a", "#ff7a7d"],
    "--color-on-accent": ["#ffffff", "#2a0507"],
    "--color-text-accent": ["#1c4a8f", "#9dbcff"],
    "--color-icon-accent": ["#bd1f2a", "#ff7a7d"],
    "--color-background-body": ["#d9e5df", "#111614"],
    "--color-background-surface": ["#ffffff", "#1c2321"],
    "--color-background-card": ["#ffffff", "#1c2321"],
    "--color-background-popover": ["#ffffff", "#242c2a"],
    "--color-text-primary": ["#14191a", "#eef3f0"],
    "--color-text-secondary": ["#3d4946", "#c0cbc6"],
    "--color-border": ["#14191a24", "#eef3f026"],
    "--color-border-control": ["#5d6b66", "#8d9a95"],
    "--radius-element": "6px",
    "--radius-container": "10px",
    "--radius-page": "12px",
    "--size-element-md": "44px",
    "--size-element-lg": "52px",
  },
});
