#!/usr/bin/env bash
# Asks the live (or local) iSmarq AI chat endpoint a fixed list of everyday questions and prints,
# per question, which knowledge-base intent answered it ("-" = none, the assistant then falls back
# to the AI model or offers a support request). Sends no e-mail and writes nothing.
#
# Usage: bash scripts/live-kb-coverage.sh [base-url]
set -u
BASE="${1:-https://3boxesjobs.com}"

while IFS= read -r question; do
  [ -z "$question" ] && continue
  bash "$(dirname "$0")/live-chat-check.sh" "$question" "$BASE" | node -e '
    let input = ""
    process.stdin.on("data", (chunk) => { input += chunk })
    process.stdin.on("end", () => {
      const meta = /engine=(\S+) intent=(\S+)/.exec(input)
      const time = /total time: ([\d.]+ s)/.exec(input)
      console.log((meta && meta[2] === "-" ? "NO MATCH " : "answered ") + "| " + process.argv[1] + " | " + (meta ? meta[1] + "/" + meta[2] : "?") + " | " + (time ? time[1] : "?"))
    })
  ' "$question"
done <<'QUESTIONS'
How do I create an account?
How do I register as a job seeker?
How do I withdraw my application?
Can I edit my job after posting it?
How will I know if the employer saw my application?
Do you have a mobile app?
Is 3 Boxes Jobs free for job seekers?
How do I change my email address?
What is AI Ranking?
My company is still not verified, what should I do?
How do I schedule an interview?
How many jobs can I post on the free plan?
Where can I see jobs in Kenya?
What is Skill Gap?
How do I contact support?
QUESTIONS
