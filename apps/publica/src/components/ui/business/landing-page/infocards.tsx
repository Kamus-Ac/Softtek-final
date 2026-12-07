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
                        <h3 className="infocard-title">Info Card 1</h3>
                    </div>
                    <p className="infocard-description">This is the description for Info Card 1.</p>
                </div>
                <div className="infocard">
                    <div className="infocard-head">
                        <CookingPot className="infocard-icon" />
                        <h3 className="infocard-title">Info Card 2</h3>
                    </div>
                    <p className="infocard-description">This is the description for Info Card 2.</p>
                </div>
                <div className="infocard">
                    <div className="infocard-head">
                        <Users className="infocard-icon" />
                        <h3 className="infocard-title">Info Card 3</h3>
                    </div>
                    <p className="infocard-description">This is the description for Info Card 3.</p>
                </div>
            </div>
        </section>
    )
}
export default InfoCards;