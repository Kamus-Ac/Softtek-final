import '../../../../App.css'

import { BoxDashed, CookingPot, Users } from 'lucide-react';
import useSectionReveal from './use-section-reveal';

function InfoCards() {
    const sectionRef = useSectionReveal();

    return(
        <section ref={sectionRef} className="Landing-benefits landing-section landing-reveal">
            
        </section>
    )
}
export default InfoCards;