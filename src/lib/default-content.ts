/**
 * Default copy for the editable content pages. The first public read of a
 * known slug seeds these into the database, so About / Privacy / Terms are
 * live and admin-editable without a deploy.
 */

export const DEFAULT_PAGES = [
  { slug: 'about' },
  { slug: 'privacy-policy' },
  { slug: 'terms' },
] as const

export function defaultPageFor(slug: string): { slug: string; title: string; content: string; metaDescription: string } {
  switch (slug) {
    case 'about':
      return {
        slug,
        title: 'About 3 Boxes Jobs',
        metaDescription: '3 Boxes Jobs connects job seekers with verified employers — search live vacancies, build a CV, apply in minutes, and let recruiters find you.',
        content: [
          '# About us',
          '',
          '3 Boxes Jobs is a recruitment portal built around a simple idea: hiring should take three boxes — the right person, the right role, and the right employer — ticked quickly and fairly.',
          '',
          '## What we do',
          '',
          'We run a live jobs marketplace where job seekers search verified vacancies, build and upload CVs, apply in minutes, and track every application in one place. Employers, recruiters and HR teams post jobs, screen applicants with AI-assisted tools, schedule interviews and manage offers from the same platform.',
          '',
          '## For job seekers',
          '',
          '- Search thousands of live roles by title, skill, city and salary — updated daily.',
          '- Build a professional CV step by step, or upload your existing PDF/DOCX and we parse it for you.',
          '- Apply once and reuse your profile across every application.',
          '- Get interview invitations, status updates and saved-job alerts as they happen.',
          '',
          '## For employers',
          '',
          '- Post vacancies that reach matched, verified candidates the same day.',
          '- Screen with AI skill-gap and job-fit scoring, manage interviews and offers.',
          '- Track sourcing pipelines, agencies and compliance from a single dashboard.',
          '',
          '## Our promise',
          '',
          'Every job posting is reviewed before it goes live, candidate data is never sold, and application status is always visible to the person who applied. If you ever have a problem, our team answers every enquiry sent through the Contact page.',
        ].join('\n'),
      }
    case 'privacy-policy':
      return {
        slug,
        title: 'Privacy Policy',
        metaDescription: 'How 3 Boxes Jobs collects, uses and protects your personal data — profiles, applications, analytics and your rights.',
        content: [
          '# Privacy policy',
          '',
          'This policy explains what personal data 3 Boxes Jobs ("we", "the portal") collects, why, and what you can control. It applies to the website, the mobile app and the employer portals. Last updated: December 2025.',
          '',
          '## What we collect',
          '',
          '- **Account data** — your name, e-mail, phone number and password (stored only as a salted hash), plus your role on the portal.',
          '- **Profile data** — the CV, skills, experience, education and photo you add, and the applications you submit.',
          '- **Usage data** — pages visited, searches made, and approximate city/country derived from your IP address, used in aggregate to improve the portal.',
          '- **Login awareness** — device, browser and approximate location of each sign-in, shown to you for security.',
          '',
          '## How we use it',
          '',
          'We use your data to run the service: matching you with jobs, showing recruiters your profile when you apply, sending you application and alert e-mails, keeping the platform secure, and understanding overall traffic patterns. We do not sell personal data to anyone.',
          '',
          '## Google Analytics',
          '',
          'We measure site traffic with first-party analytics and Google Analytics 4 in aggregate — page paths, searches and coarse geography. No advertising profiles are built from this data, and portal internals (admin, candidate, employer areas) are excluded.',
          '',
          '## Location',
          '',
          'With your permission, the portal can use your device GPS to show your city automatically and pre-fill job searches. The city name stays on your account; raw GPS coordinates are never stored.',
          '',
          '## Your rights',
          '',
          'You can edit or delete your CV and profile at any time, download the data on your applications, and ask us to delete your account — e-mail us from the Contact page and we action verified requests within 30 days.',
        ].join('\n'),
      }
    case 'terms':
      return {
        slug,
        title: 'Terms of Service',
        metaDescription: 'The rules for using 3 Boxes Jobs — accounts, job postings, applications, conduct and liability, in plain language.',
        content: [
          '# Terms of service',
          '',
          'These terms govern your use of 3 Boxes Jobs. By creating an account or using the portal you accept them. Last updated: December 2025.',
          '',
          '## Accounts',
          '',
          'You must provide accurate registration details and keep your password confidential. Job seekers may hold one candidate account; employers and recruiters may hold one account per organisation. We can suspend accounts that break these terms, post fraudulent jobs, or scrape the platform.',
          '',
          '## Job postings and applications',
          '',
          'Employers are responsible for the accuracy and legality of the vacancies they post, and must genuinely intend to hire for every listed role. Job seekers are responsible for the accuracy of their CVs and applications. Applying is free for candidates; we never charge job seekers for applications or interviews.',
          '',
          '## Content you upload',
          '',
          'You keep ownership of your CV, profile and postings, and grant us the licence needed to store and display them inside the portal for recruitment purposes. Do not upload content you have no right to share, and do not include sensitive data (national IDs, health records) in free-text fields.',
          '',
          '## AI-assisted features',
          '',
          'Skill-gap, job-fit and screening tools provide automated suggestions to support decisions — they are advisory only and never a sole basis for rejecting a candidate.',
          '',
          '## Liability',
          '',
          'The portal is provided "as is". We are not party to employment contracts and are not liable for hiring outcomes. To the maximum extent permitted by law, our aggregate liability to you is limited to the fees you paid us in the 12 months before the claim.',
          '',
          '## Contact',
          '',
          'Questions about these terms go through the Contact page — every enquiry is answered by our team.',
        ].join('\n'),
      }
    default:
      return { slug, title: slug, content: `# ${slug}`, metaDescription: '' }
  }
}
