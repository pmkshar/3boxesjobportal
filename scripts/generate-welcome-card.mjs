// Generates the welcome greeting card used at the top of the welcome email
// (referenced as https://3boxesjobs.com/images/welcome-card.jpg) and the
// feedback popup header. Wide landscape, brand colors, no text baked in —
// text lives in the HTML so it stays selectable and translatable.
import ZAI from 'z-ai-web-dev-sdk'
import fs from 'fs'

async function main() {
  const zai = await ZAI.create()
  const response = await zai.images.generations.create({
    prompt:
      'Elegant flat-design greeting card illustration, wide horizontal banner. A warm sunrise over a stylized modern city skyline of India with a laptop, briefcase and graduation cap floating among soft clouds and confetti. Deep emerald green (#014217) background with golden-orange (#f26405) sunrise glow accents, cream and white decorative shapes, subtle geometric pattern, generous empty space in the center-left for overlay text. Professional, celebratory, welcoming mood. No text, no letters, no words.',
    size: '1440x736',
  })
  const base64 = response.data[0].base64
  fs.mkdirSync('public/images', { recursive: true })
  fs.writeFileSync('public/images/welcome-card.png', Buffer.from(base64, 'base64'))
  console.log('saved public/images/welcome-card.png')
}

main().catch((error) => {
  console.error('generation failed:', error)
  process.exit(1)
})
