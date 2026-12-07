#!/usr/bin/env bash
# Asks the live iSmarq AI chat endpoint one question and prints the stream events it returns
# (meta = engine and intent, then the answer pieces, then done). Sends no e-mail and writes nothing.
#
# Usage: bash scripts/live-chat-check.sh "your question" [base-url]
set -u
QUESTION="${1:?usage: live-chat-check.sh \"question\" [base-url]}"
BASE="${2:-https://3boxesjobs.com}"

PAYLOAD=$(node -e 'process.stdout.write(JSON.stringify({ messages: [{ role: "user", text: process.argv[1] }], role: "JOB_SEEKER" }))' "$QUESTION")
START=$(date +%s%N)
curl -s -m 45 -N -X POST "$BASE/api/support/chat" -H "Content-Type: application/json" -H "Accept: text/event-stream" -d "$PAYLOAD" \
  | node -e '
    let buffer = ""
    process.stdin.on("data", (chunk) => { buffer += chunk })
    process.stdin.on("end", () => {
      const t0 = Number(process.argv[1])
      let text = ""
      for (const block of buffer.split("\n\n")) {
        const line = block.split("\n").find((item) => item.startsWith("data:"))
        if (!line) continue
        try {
          const event = JSON.parse(line.slice(5))
          if (event.t === "meta") console.log("meta   engine=" + event.engine + " intent=" + (event.intent ?? "-") + " offerRequest=" + event.offerRequest)
          else if (event.t === "delta") text += event.text
          else if (event.t === "done") console.log("done   failed=" + Boolean(event.failed) + " offerRequest=" + Boolean(event.offerRequest))
        } catch { /* not a JSON event */ }
      }
      console.log("answer (" + text.length + " chars): " + text.slice(0, 420))
      console.log("total time: " + ((Date.now() - t0) / 1000).toFixed(1) + " s")
    })
  ' "$(( $(date +%s%N) / 1000000 ))"
