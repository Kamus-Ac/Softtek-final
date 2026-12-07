'use client';

import '../../../../App.css'

import { BoxDashed, CookingPot, Users } from 'lucide-react';
import useSectionReveal from './use-section-reveal';

function InfoCards() {
    const sectionRef = useSectionReveal();

    return(
        <section ref={sectionRef} className="Landing-infocards landing-section landing-reveal">
            <div className="grid w-full max-w-[96rem] bg-white/5 rounded-lg grid-cols-1 gap-8 px-4 py-8 sm:grid-cols-2 lg:grid-cols-3 font-dm-sans">
                <div className="infocard">
                    <div className="infocard-head">
                        <BoxDashed className="infocard-icon" />
                        <h3 className="infocard-title">AI-Powered vision</h3>
                    </div>
                    <p className="infocard-description">Automated monitoring that detects unattended tables and optimizes service response times in real time.</p>
                </div>
                <div className="infocard">
                    <div className="infocard-head">
                        <CookingPot className="infocard-icon" />
                        <h3 className="infocard-title">Centralized Management</h3>
                    </div>
                    <p className="infocard-description">Manage tables, orders, and reservations through an intuitive platform with real-time updates and alerts.</p>
                </div>
                <div className="infocard">
                    <div className="infocard-head">
                        <Users className="infocard-icon" />
                        <h3 className="infocard-title">Public platform</h3>
                    </div>
                    <p className="infocard-description">Discover restaurants, check availability, and book your next dining experience from anywhere.</p>
                </div>
            </div>
        </section>
    )
}
export default InfoCards;