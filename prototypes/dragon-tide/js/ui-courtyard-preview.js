"use strict";

// Explicit, repeatable playtest entry. Campaign saves use a different namespace.
const COURTYARD_TRIAL = { flock: 60, era: 2, updateMs: 350 };
const COURTYARD_TRIAL_TEXT = {
  ja: {
    title: "大回廊砦と市場", subtitle: "城塞・配置プレイテスト",
    description: "火竜60体で砦の入口から開始。左右の回廊を崩し、隣の市場へ群れを流してみてください。",
    instructions: "画面をなぞって群れを誘導。長押しでも移動できます。",
    save: "試遊専用セーブを使用します。通常プレイの進行には影響しません。",
    start: "砦を試す", restart: "最初から試す", roofs: "回廊", market: "市場", complete: "砦と市場を破壊しました",
    missing: "このシードでは砦を配置できませんでした。シード4242で再度お試しください。",
  },
  en: {
    title: "Courtyard Keep & Market", subtitle: "Fortress layout playtest",
    description: "Start at the keep with 60 fire dragons. Break the gallery wings, then sweep through the nearby market.",
    instructions: "Draw a path or hold to guide your flock.",
    save: "Separate playtest saves. Your regular campaign is unaffected.",
    start: "Try the keep", restart: "Restart trial", roofs: "Galleries", market: "Market", complete: "Keep and market destroyed",
    missing: "No keep could be placed for this seed. Please try seed 4242.",
  },
};
let courtyardTrialBuildings = [];

function courtyardTrialText() { return COURTYARD_TRIAL_TEXT[currentLang] || COURTYARD_TRIAL_TEXT.ja; }

function initCourtyardPreview() {
  const text = courtyardTrialText();
  // The regular title remains intact outside this explicit preview URL.
  titleOverlayEl.classList.remove("visible");
  const style = document.createElement("style");
  style.textContent = `
    #courtyard-intro{position:fixed;inset:0;z-index:900;display:grid;place-items:center;background:rgba(8,14,20,.87);padding:24px;box-sizing:border-box;color:#f3e9d6;font-family:system-ui,sans-serif}
    #courtyard-intro section{max-width:440px;width:100%;box-sizing:border-box;padding:28px;border:1px solid #807255;border-radius:18px;background:#17242b;box-shadow:0 18px 80px #0008}
    #courtyard-intro h1{font-size:28px;margin:10px 0 18px}#courtyard-intro p{font-size:15px;line-height:1.8}#courtyard-intro small{display:block;color:#b5c4c7;line-height:1.7}
    #courtyard-intro button{margin-top:22px;width:100%;padding:14px;border:0;border-radius:9px;background:#e4b969;color:#19272d;font-weight:bold;font-size:17px;cursor:pointer}
    #courtyard-trial-panel{position:fixed;bottom:32px;left:10px;z-index:80;max-width:calc(100vw - 120px);padding:8px 10px;border:1px solid #7a725b;border-radius:9px;background:#13212aeb;color:#eadbbd;font:12px/1.5 system-ui,sans-serif;pointer-events:auto}
    #courtyard-trial-panel button{margin-top:4px;padding:4px 9px;background:#35464e;color:#f4e7ce;border:1px solid #66777b;border-radius:5px;cursor:pointer}
  `;
  document.head.appendChild(style);
  const intro = document.createElement("div");
  intro.id = "courtyard-intro";
  intro.setAttribute("role", "dialog");
  intro.setAttribute("aria-label", text.title);
  const section = document.createElement("section");
  for (const [tag, content] of [["small", text.subtitle], ["h1", text.title], ["p", text.description], ["p", text.instructions], ["small", text.save]]) {
    const element = document.createElement(tag);
    element.textContent = content;
    section.appendChild(element);
  }
  const start = document.createElement("button");
  start.id = "courtyard-start";
  start.textContent = text.start;
  start.addEventListener("click", () => {
    start.disabled = true;
    if (startCourtyardTrial()) intro.remove();
    else { start.disabled = false; section.querySelector("p").textContent = text.missing; }
  });
  section.appendChild(start);
  intro.appendChild(section);
  document.body.appendChild(intro);
}

function startCourtyardTrial() {
  if (!COURTYARD_PREVIEW_ENABLED) return false;
  profile = defaultProfile();
  profile.options.lang = currentLang;
  recomputePermaBuff();
  gameState = "title";
  beginRun("fire");
  debugStartStage(COURTYARD_TRIAL.era, SHAPE_CITADEL);
  if (!courtyardPreviewSite) { autoplayPaused = true; return false; }
  endRunIntroZoom();
  setAssistMode(ASSIST_MANUAL);
  // A disclosed fixed flock makes the layout accessible without a long campaign.
  START_X = courtyardPreviewSite.entrance.x;
  START_Y = courtyardPreviewSite.entrance.y;
  resetBoidsForStageStart(COURTYARD_TRIAL.flock);
  resetLeader();
  cam.x = START_X; cam.y = START_Y;
  cam.scale = calcTargetCamScale(COURTYARD_TRIAL.flock);
  runMaxFlock = COURTYARD_TRIAL.flock;
  courtyardTrialBuildings = settlements.filter(building => building._courtyardPart);
  snapshotRunSave();
  updateHUDStage(); updateHUDBuildings();
  dismissStageIntro();
  const panel = document.createElement("div");
  panel.id = "courtyard-trial-panel";
  const status = document.createElement("div");
  status.id = "courtyard-trial-status";
  panel.appendChild(status);
  const restart = document.createElement("button");
  restart.textContent = courtyardTrialText().restart;
  restart.addEventListener("click", () => location.reload());
  panel.appendChild(restart);
  document.body.appendChild(panel);
  const refresh = () => {
    const text = courtyardTrialText();
    const roofs = courtyardTrialBuildings.filter(building => ["left", "right", "back"].includes(building._courtyardPart));
    const market = courtyardTrialBuildings.filter(building => building._courtyardPart === "market");
    const destroyed = buildings => buildings.filter(building => building.fallen).length;
    status.textContent = courtyardTrialBuildings.length && courtyardTrialBuildings.every(building => building.fallen)
      ? text.complete
      : `${text.roofs} ${destroyed(roofs)}/${roofs.length} · ${text.market} ${destroyed(market)}/${market.length}`;
  };
  refresh();
  setInterval(refresh, COURTYARD_TRIAL.updateMs);
  return true;
}

