// Turns a reply into elements.
import { h } from "./dom.js";
import { parseBlocks } from "../lib/markup.js";
import { parseTime } from "../lib/captions.js";

export function timeButton(label, t, onSeek) {
  return h("button", { type: "button", class: "moment", title: `Play from ${label}`, onclick: () => onSeek(t) }, label);
}

function inline(tokens, ctx) {
  return tokens.map((token, i) => {
    if (token.type === "bold") return h("strong", {}, inline(token.children, ctx));
    if (token.type === "code") return h("code", {}, token.text);
    // A time past the end of the video is one the model made up.
    if (token.type === "time" && token.t <= ctx.duration + 1) {
      return [tokens[i - 1]?.type === "time" && " ", timeButton(token.text, token.t, ctx.onSeek)];
    }
    return token.type === "time" ? "" : token.text;
  });
}

export function renderAnswer(text, ctx) {
  return parseBlocks(text).map((block) =>
    block.type === "p"
      ? h("p", {}, inline(block.items, ctx))
      : h(block.type, {}, block.items.map((item) => h("li", {}, inline(item, ctx)))),
  );
}

export function renderQuiz(turn, { onSeek, onChange }) {
  const picks = (turn.picks ??= {});
  const root = h("div", { class: "quiz" });

  const draw = () => {
    const done = Object.keys(picks).length;
    const right = turn.quiz.filter((q, i) => picks[i] === q.answer).length;
    root.replaceChildren(
      h(
        "ol",
        {},
        turn.quiz.map((q, i) => {
          const picked = picks[i];
          const answered = picked !== undefined;
          return h(
            "li",
            {},
            h("p", { class: "quiz-q", id: `quiz-${i}` }, q.q),
            h(
              "div",
              { class: "quiz-options", role: "group", "aria-labelledby": `quiz-${i}` },
              q.options.map((option, n) => {
                const state = !answered ? "" : n === q.answer ? "right" : n === picked ? "wrong" : "rest";
                return h(
                  "button",
                  {
                    type: "button",
                    class: `option ${state}`,
                    disabled: answered,
                    onclick: () => {
                      picks[i] = n;
                      onChange();
                      draw();
                      root.querySelectorAll(".quiz-why")[Object.keys(picks).map(Number).sort((a, b) => a - b).indexOf(i)]?.focus();
                    },
                  },
                  h("span", {}, option),
                  state === "right" && h("b", {}, "Right answer"),
                  state === "wrong" && h("b", {}, "Your pick"),
                );
              }),
            ),
            answered &&
              h("p", { class: "quiz-why", tabindex: "-1" }, q.why, " ", q.time && timeButton(q.time, parseTime(q.time), onSeek)),
          );
        }),
      ),
      h(
        "p",
        { class: "quiz-score", role: "status" },
        done === turn.quiz.length ? `You got ${right} of ${done} right.` : `${done} of ${turn.quiz.length} answered`,
      ),
    );
  };
  draw();
  return root;
}
