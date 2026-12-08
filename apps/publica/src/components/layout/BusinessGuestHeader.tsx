import Image from 'next/image'
import Link from 'next/link'
import brand_dark from '../../assets/brand-dark.svg'
import '../../App.css'

function Header() {
  return (
    <header className="App-header">
        <Link href="/" className="flex flex-row items-end justify-start">
          <Image src={brand_dark} alt="Zomak" className="header-brand" />
          <span className="text-white text-sm pb-0.5 tracking-wider font-light">SYSTEM</span>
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