'use client'

import { useState, useEffect } from 'react'
import { useAuthStore } from '@/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import {
  Check, Zap, Crown, Building2, Star, Sparkles,
  Loader2, ArrowRight, X, ChevronRight, Shield,
  Headphones, Brain, Users, FileText, BarChart3,
  Globe, Lock, CreditCard,
} from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────────

interface Plan {
  id: string
  name: string
  price: number
  currency: string
  interval: string
  features: string[]
  limits: any
  popular?: boolean
  planKey: string
}

// ─── Plan Icons & Colors ────────────────────────────────────────────

const planConfig: Record<string, { icon: any; color: string; bgColor: string; borderColor: string }> = {
  free: { icon: Zap, color: 'text-gray-600', bgColor: 'bg-gray-50', borderColor: 'border-gray-200' },
  starter: { icon: Star, color: 'text-blue-600', bgColor: 'bg-blue-50', borderColor: 'border-blue-200' },
  professional: { icon: Crown, color: 'text-purple-600', bgColor: 'bg-purple-50', borderColor: 'border-purple-200' },
  enterprise: { icon: Building2, color: 'text-amber-600', bgColor: 'bg-amber-50', borderColor: 'border-amber-200' },
}

// ─── Component ──────────────────────────────────────────────────────

export function PricingPage() {
  const { user, token } = useAuthStore()
  const [plans, setPlans] = useState<Plan[]>([])
  const [currentPlanKey, setCurrentPlanKey] = useState<string>('free')
  const [annual, setAnnual] = useState(false)
  const [loading, setLoading] = useState(true)
  const [subscribing, setSubscribing] = useState<string | null>(null)

  // Load plans
  useEffect(() => {
    const loadPlans = async () => {
      try {
        const res = await fetch('/api/subscriptions/plans')
        if (res.ok) {
          const data = await res.json()
          setPlans(data.data || [])
        }
      } catch {
        console.error('Failed to load plans')
      } finally {
        setLoading(false)
      }
    }
    loadPlans()
  }, [])

  // Load current subscription
  useEffect(() => {
    if (!user) return
    const loadCurrent = async () => {
      try {
        const res = await fetch(`/api/subscriptions/current?userId=${user.id}`)
        if (res.ok) {
          const data = await res.json()
          setCurrentPlanKey(data.data?.planKey || 'free')
        }
      } catch {}
    }
    loadCurrent()
  }, [user])

  // Subscribe
  const handleSubscribe = async (planKey: string) => {
    if (!user) {
      toast.error('Please log in to subscribe')
      return
    }

    if (planKey === 'enterprise') {
      toast.info('Please contact our sales team for Enterprise pricing.')
      return
    }

    if (planKey === currentPlanKey) {
      toast.info('You are already on this plan')
      return
    }

    setSubscribing(planKey)
    try {
      const res = await fetch('/api/subscriptions/current', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          planKey,
          interval: annual ? 'yearly' : 'monthly',
        }),
      })

      if (res.ok) {
        const data = await res.json()
        if (data.data?.type === 'checkout' && data.data?.url) {
          // Redirect to Stripe Checkout
          window.location.href = data.data.url
        } else if (data.data?.type === 'free') {
          toast.success('Free plan activated!')
          setCurrentPlanKey('free')
        } else if (data.data?.type === 'contact_sales') {
          toast.info('Please contact our sales team for Enterprise pricing.')
        }
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to start checkout')
      }
    } catch {
      toast.error('Failed to subscribe')
    } finally {
      setSubscribing(null)
    }
  }

  // Manage subscription
  const handleManage = async () => {
    if (!user) return
    try {
      const res = await fetch('/api/subscriptions/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, action: 'portal' }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data.data?.url) {
          window.location.href = data.data.url
        }
      }
    } catch {
      toast.error('Failed to open billing portal')
    }
  }

  // Calculate price display
  const getPrice = (plan: Plan): number => {
    if (annual && plan.price > 0) {
      return Math.round(plan.price * 12 * 0.8) // 20% annual discount
    }
    return plan.price
  }

  const formatPrice = (price: number): string => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(price)
  }

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-8">
      {/* Header */}
      <div className="text-center space-y-3">
        <h2 className="text-3xl font-bold text-gray-900">
          Choose Your Plan
        </h2>
        <p className="text-gray-500 max-w-2xl mx-auto">
          Scale your hiring with AI-powered recruitment tools. All plans include core features with increasing limits and AI capabilities.
        </p>

        {/* Annual toggle */}
        <div className="flex items-center justify-center gap-3 pt-2">
          <span className={`text-sm ${!annual ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>Monthly</span>
          <Switch checked={annual} onCheckedChange={setAnnual} />
          <span className={`text-sm ${annual ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>
            Annual
            <Badge className="ml-1.5 bg-emerald-100 text-emerald-700 text-[10px] px-1.5 py-0">Save 20%</Badge>
          </span>
        </div>
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
        {plans.map((plan) => {
          const config = planConfig[plan.planKey] || planConfig.free
          const Icon = config.icon
          const isCurrentPlan = plan.planKey === currentPlanKey
          const price = getPrice(plan)
          const isEnterprise = plan.planKey === 'enterprise'
          const isPopular = plan.planKey === 'professional'

          return (
            <Card
              key={plan.id}
              className={`relative transition-all hover:shadow-lg ${
                isPopular ? 'ring-2 ring-purple-500 shadow-lg' : ''
              } ${isCurrentPlan ? 'ring-2 ring-emerald-500' : ''}`}
            >
              {isPopular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge className="bg-purple-600 text-white px-3 py-0.5 text-xs">
                    <Sparkles className="h-3 w-3 mr-1" /> Most Popular
                  </Badge>
                </div>
              )}

              {isCurrentPlan && !isPopular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge className="bg-emerald-600 text-white px-3 py-0.5 text-xs">
                    Current Plan
                  </Badge>
                </div>
              )}

              <CardHeader className="text-center pb-2 pt-6">
                <div className={`mx-auto w-12 h-12 rounded-xl flex items-center justify-center mb-3 ${config.bgColor}`}>
                  <Icon className={`h-6 w-6 ${config.color}`} />
                </div>
                <CardTitle className="text-xl">{plan.name}</CardTitle>
                <div className="mt-2">
                  {isEnterprise ? (
                    <span className="text-2xl font-bold text-gray-900">Custom</span>
                  ) : (
                    <>
                      <span className="text-3xl font-bold text-gray-900">
                        {price === 0 ? 'Free' : formatPrice(price)}
                      </span>
                      {price > 0 && (
                        <span className="text-sm text-gray-500">
                          /{annual ? 'year' : 'mo'}
                        </span>
                      )}
                    </>
                  )}
                </div>
                {annual && plan.price > 0 && !isEnterprise && (
                  <p className="text-xs text-emerald-600 mt-1">
                    Save {formatPrice(plan.price * 12 - price)}/year
                  </p>
                )}
              </CardHeader>

              <CardContent className="space-y-4">
                <Separator />

                {/* Features */}
                <ul className="space-y-2.5">
                  {(plan.features || []).map((feature, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <Check className={`h-4 w-4 flex-shrink-0 mt-0.5 ${config.color}`} />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                <div className="pt-2">
                  {isCurrentPlan ? (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={handleManage}
                    >
                      <CreditCard className="h-4 w-4 mr-1.5" /> Manage Billing
                    </Button>
                  ) : isEnterprise ? (
                    <Button
                      variant="outline"
                      className="w-full border-amber-300 text-amber-700 hover:bg-amber-50"
                      onClick={() => handleSubscribe('enterprise')}
                    >
                      Contact Sales <ArrowRight className="h-4 w-4 ml-1" />
                    </Button>
                  ) : (
                    <Button
                      className={`w-full ${
                        isPopular
                          ? 'bg-purple-600 hover:bg-purple-700 text-white'
                          : plan.planKey === 'starter'
                          ? 'bg-blue-600 hover:bg-blue-700 text-white'
                          : 'bg-gray-900 hover:bg-gray-800 text-white'
                      }`}
                      onClick={() => handleSubscribe(plan.planKey)}
                      disabled={subscribing === plan.planKey}
                    >
                      {subscribing === plan.planKey ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      ) : null}
                      {plan.price === 0 ? 'Get Started' : 'Subscribe'} <ArrowRight className="h-4 w-4 ml-1" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Feature Comparison Table */}
      <div className="max-w-5xl mx-auto">
        <h3 className="text-xl font-bold text-gray-900 mb-4 text-center">Feature Comparison</h3>
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left p-4 font-semibold text-gray-700">Feature</th>
                    <th className="text-center p-4 font-semibold text-gray-700">Free</th>
                    <th className="text-center p-4 font-semibold text-gray-700">Starter</th>
                    <th className="text-center p-4 font-semibold text-purple-700">Professional</th>
                    <th className="text-center p-4 font-semibold text-gray-700">Enterprise</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { feature: 'Job Postings', free: '3', starter: '15', pro: 'Unlimited', enterprise: 'Unlimited' },
                    { feature: 'Applications / month', free: '50', starter: '200', pro: 'Unlimited', enterprise: 'Unlimited' },
                    { feature: 'AI Resume Screening', free: 'Basic', starter: '✓', pro: 'Advanced', enterprise: 'Custom AI' },
                    { feature: 'AI Candidate Ranking', free: '—', starter: '✓', pro: '✓', enterprise: '✓' },
                    { feature: 'Bulk Resume Upload', free: '—', starter: '—', pro: '✓', enterprise: '✓' },
                    { feature: 'Interview Scheduling', free: '10 / mo', starter: '✓', pro: '✓', enterprise: '✓' },
                    { feature: 'Analytics Dashboard', free: '—', starter: '—', pro: '✓', enterprise: '✓' },
                    { feature: 'Team Members', free: '1', starter: '3', pro: '10', enterprise: 'Unlimited' },
                    { feature: 'SSO / Security', free: '—', starter: '—', pro: '—', enterprise: '✓' },
                    { feature: 'Custom Integrations', free: '—', starter: '—', pro: '—', enterprise: '✓' },
                    { feature: 'Dedicated Support', free: 'Email', starter: 'Priority Email', pro: 'Phone + Email', enterprise: '24/7 Dedicated' },
                  ].map((row, i) => (
                    <tr key={i} className="border-b border-gray-50 last:border-0">
                      <td className="p-4 text-gray-700 font-medium">{row.feature}</td>
                      <td className="p-4 text-center text-gray-600">{row.free}</td>
                      <td className="p-4 text-center text-gray-600">{row.starter}</td>
                      <td className="p-4 text-center text-purple-700 font-medium">{row.pro}</td>
                      <td className="p-4 text-center text-gray-600">{row.enterprise}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* FAQ / Trust badges */}
      <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-gray-500">
        {[
          { icon: Shield, label: 'SSL Encrypted' },
          { icon: Lock, label: 'Data Privacy' },
          { icon: Headphones, label: '24/7 Support' },
          { icon: Globe, label: 'Cancel Anytime' },
        ].map(({ icon: Icon, label }) => (
          <div key={label} className="flex items-center gap-1.5">
            <Icon className="h-4 w-4 text-gray-400" />
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
