import brand_dark from '../../../../assets/brand-dark.svg'
import '../../../../App.css'

function Header() {
  return (
    <header className="App-header">
        <a href="/">
          <img src={brand_dark} alt="Zomak" className="header-brand" />
        </a>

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