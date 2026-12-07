import Image from 'next/image'
import Link from 'next/link'
import brand_dark from '../../assets/brand-dark.svg'
import '../../App.css'

function Header() {
  return (
    <header className="App-header">
        <Link href="/">
          <Image src={brand_dark} alt="Zomak" className="header-brand" />
        </Link>

        <div className="hidden md:flex gap-4">
            <button className="secondary-button w-30 lg:w-34">
                Log in
            </button>

            <button className="accent-button w-30 lg:w-34">
                Begin
            </button>
        </div>
    </header>
  );
}

export default Header;