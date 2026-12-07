import '../../../../App.css'

import Collab1 from '../../../../assets/images/landing-page/collaborators/regiomontacosdonchepo.webp'
import Collab2 from '../../../../assets/images/landing-page/collaborators/shakeshack.webp'
import Collab3 from '../../../../assets/images/landing-page/collaborators/chilo.webp'
import Collab4 from '../../../../assets/images/landing-page/collaborators/seabirdcoffee.webp'
import Collab5 from '../../../../assets/images/landing-page/collaborators/rolandcoffeebar.webp'

function Collaborators() {
    return(
        <section className="Landing-Collaborators landing-section">
          
          <h3 className="font-inter font-semibold text-xl text-text dark:text-white">Teams that trust us</h3>
          <div className ="Collaborators-carousel">
            <div className="Collaborators-group">
              <img src={Collab1.src} alt="Regiomontacos Don Chepo brand logo" className="Collaborators-item"></img>
              <img src={Collab2.src} alt="Shake Shack brand logo" className="Collaborators-item"></img>
              <img src={Collab3.src} alt="Chilo brand logo" className="Collaborators-item"></img>
              <img src={Collab4.src} alt="Seabird Coffee brand logo" className="Collaborators-item"></img>
              <img src={Collab5.src} alt="Roland Coffee Bar brand logo" className="Collaborators-item"></img>
            </div>

            <div aria-hidden className="Collaborators-group">
              <img src={Collab1.src} alt="Regiomontacos Don Chepo brand logo" className="Collaborators-item"></img>
              <img src={Collab2.src} alt="Shake Shack brand logo" className="Collaborators-item"></img>
              <img src={Collab3.src} alt="Chilo brand logo" className="Collaborators-item"></img>
              <img src={Collab4.src} alt="Seabird Coffee brand logo" className="Collaborators-item"></img>
              <img src={Collab5.src} alt="Roland Coffee Bar brand logo" className="Collaborators-item"></img>
            </div>
          </div>
        </section>
    );
}
export default Collaborators;