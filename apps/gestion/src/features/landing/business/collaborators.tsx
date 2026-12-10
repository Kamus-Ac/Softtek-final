import Image from 'next/image';

import Collab1 from '@/assets/images/landing-page/collaborators/regiomontacosdonchepo.webp';
import Collab2 from '@/assets/images/landing-page/collaborators/shakeshack.webp';
import Collab3 from '@/assets/images/landing-page/collaborators/chilo.webp';
import Collab4 from '@/assets/images/landing-page/collaborators/seabirdcoffee.webp';
import Collab5 from '@/assets/images/landing-page/collaborators/rolandcoffeebar.webp';

function Collaborators() {
  return (
    <section className="Landing-Collaborators landing-section">
      <h3 className="font-inter font-semibold text-xl text-white">
        Teams that trust us
      </h3>
      <div className="Collaborators-carousel">
        <div className="Collaborators-group">
          <Image
            src={Collab1}
            alt="Regiomontacos Don Chepo brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab2}
            alt="Shake Shack brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab3}
            alt="Chilo brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab4}
            alt="Seabird Coffee brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab5}
            alt="Roland Coffee Bar brand logo"
            className="Collaborators-item"
          />
        </div>

        <div aria-hidden className="Collaborators-group">
          <Image
            src={Collab1}
            alt="Regiomontacos Don Chepo brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab2}
            alt="Shake Shack brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab3}
            alt="Chilo brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab4}
            alt="Seabird Coffee brand logo"
            className="Collaborators-item"
          />
          <Image
            src={Collab5}
            alt="Roland Coffee Bar brand logo"
            className="Collaborators-item"
          />
        </div>
      </div>
    </section>
  );
}
export default Collaborators;
