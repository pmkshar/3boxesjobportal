'use client'

import { Shield } from 'lucide-react'
import { ThreeBoxesLogo3D } from './LandingPage'
import Link from 'next/link'

export function PortalFooter() {
  return (
    <footer className="bg-[#f8faff] border-t border-[#e0e6f7] text-[#4f5e64] py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-8">
          <div className="lg:col-span-2">
            <div className="mb-4">
              <ThreeBoxesLogo3D size={500} className="h-[78px] sm:h-[88px] w-auto" />
            </div>
            <p className="text-sm leading-relaxed max-w-sm">India&apos;s first AI-powered career platform with smart resume building, AI mock interviews, skill auto-updates, and intelligent job matching. The three boxes represent the complete career journey.</p>
            <div className="mt-4 flex items-center gap-2 text-xs text-[#7F839A]">
              <Shield className="h-3.5 w-3.5" /> Your data is secure and private
            </div>
          </div>
          <div>
            <h4 className="font-semibold text-[#0E0E23] mb-3 text-sm">For Job Seekers</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/find-jobs" className="hover:text-[#4d7cff] cursor-pointer transition-colors">Find Jobs</Link></li>
              <li><Link href="/ai-features" className="hover:text-[#4d7cff] cursor-pointer transition-colors">AI Resume Builder</Link></li>
              <li><Link href="/ai-features" className="hover:text-[#4d7cff] cursor-pointer transition-colors">AI Mock Interviews</Link></li>
              <li><Link href="/training" className="hover:text-[#4d7cff] cursor-pointer transition-colors">Training Hub</Link></li>
              <li><Link href="/ai-features" className="hover:text-[#4d7cff] cursor-pointer transition-colors">Skill Auto-Update</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-[#0E0E23] mb-3 text-sm">For Employers</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/corporate" className="hover:text-[#4d7cff] cursor-pointer transition-colors">Post Jobs</Link></li>
              <li><Link href="/ai-features" className="hover:text-[#4d7cff] cursor-pointer transition-colors">AI Candidate Matching</Link></li>
              <li><Link href="/corporate" className="hover:text-[#4d7cff] cursor-pointer transition-colors">Corporate Benefits</Link></li>
              <li><Link href="/ai-features" className="hover:text-[#4d7cff] cursor-pointer transition-colors">Analytics Dashboard</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-[#0E0E23] mb-3 text-sm">Company</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/about" className="hover:text-[#4d7cff] transition-colors">About Us</Link></li>
              <li><Link href="/contact" className="hover:text-[#4d7cff] transition-colors">Contact</Link></li>
              <li><Link href="/privacy-policy" className="hover:text-[#4d7cff] transition-colors">Privacy Policy</Link></li>
              <li><Link href="/terms" className="hover:text-[#4d7cff] transition-colors">Terms of Service</Link></li>
              <li><Link href="/blog" className="hover:text-[#4d7cff] transition-colors">Blog</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-gray-700/50 mt-8 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7F839A]">
          <span>&copy; 2025 3 Boxes Jobs. All rights reserved. Powered by AI.</span>
        </div>
      </div>
    </footer>
  )
}
