import '../../App.css'

import Header from '../../components/layout/BusinessGuestHeader'

import Hero from '../../components/ui/business/landing-page/hero'
import Collaborators from '../../components/ui/business/landing-page/collaborators'
import InfoCards from '../../components/ui/business/landing-page/infocards'
import Benefits from '../../components/ui/business/landing-page/benefits'
import CallToAction from '../../components/ui/business/landing-page/calltoaction'

function Landing() {
  return (
    <div className="business-landing">
      <Header />

      <main>
        <Hero />
        <Collaborators />
        <InfoCards />
        <Benefits />
        <CallToAction />
      </main>
    </div>
  )
}

export default Landing