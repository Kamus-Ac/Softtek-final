'use client';

import '../../../../App.css'

import { Undo2 } from 'lucide-react';
import useSectionReveal from './use-section-reveal';

function InfoCards() {
    const sectionRef = useSectionReveal();

    return(
        <section ref={sectionRef} className="Landing-calltoaction landing-section landing-reveal">
            <div className="flex flex-col items-start justify-center gap-4">
                <h2 className="text-white text-6xl font-dm-sans font-bold tracking-tighter leading-12">
                    Ready to <br></br> enhance your service?
                </h2>
                <button className="invisible-accent-button">
                    Leave it to us
                    <Undo2 className="rotate-180 size-6 translate-0.5" />
                </button>
            </div>

            <div>
                <p className="text-white/70 text-lg self-start text-start font-dm-sans max-w-lg">
                    Control every single aspect of your business with our all-in-one platform. From managing your team to tracking your progress, we have everything you need to succeed.
                </p>
            </div>
        </section>
    )
}
export default InfoCards;