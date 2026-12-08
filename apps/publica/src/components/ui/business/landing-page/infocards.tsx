'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import '../../../../App.css'
import './landing.css'

import { BoxDashed, AppWindow, Users } from 'lucide-react';
import useSectionReveal from './use-section-reveal';

import InfoCard1 from '../../../../assets/images/landing-page/infocards/InfoCard1.webp'
import InfoCard2 from '../../../../assets/images/landing-page/hero-carousel/imin-technology-p7UtCeog33Q-unsplash.webp'
import InfoCard3 from '../../../../assets/images/landing-page/hero-carousel/caroline-hernandez-3-CbMmMiNYQ-unsplash.webp'

const slides = [InfoCard1, InfoCard2, InfoCard3];
const slideDuration = 7000;
const transitionDuration = 180;

function InfoCards() {
    const sectionRef = useSectionReveal();
    const [currentSlide, setCurrentSlide] = useState(0);
    const [transitionPhase, setTransitionPhase] = useState<'visible' | 'fade-out' | 'fade-in'>('visible');
    const [loadedImages, setLoadedImages] = useState<Set<string>>(() => new Set());

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            setTransitionPhase('fade-out');
        }, slideDuration - transitionDuration);

        return () => window.clearTimeout(timeout);
    }, [currentSlide]);

    const currentImage = slides[currentSlide];
    const isImageLoaded = loadedImages.has(currentImage.src);

    return(
        <section ref={sectionRef} className="Landing-infocards landing-section landing-reveal">
            <div className = "flex flex-col items-center justify-center bg-white/5 rounded-lg max-w-[96rem] overflow-hidden">
                <div className="w-full p-8 pb-0">
                    <div className="infocards-image-frame">
                        <Image
                            key={currentImage.src}
                            src={currentImage.src}
                            alt="Restaurant technology"
                            onLoad={() => {
                                setLoadedImages((loaded) => new Set(loaded).add(currentImage.src));
                            }}
                            width={1440}
                            height={2760}
                            className={`infocards-display h-128 w-full object-cover object-[25%_75%] ${
                                transitionPhase === 'fade-out'
                                    ? 'infocards-image-fade-out'
                                    : transitionPhase === 'fade-in'
                                      ? 'infocards-image-fade-in'
                                      : ''
                            }`}
                            onAnimationEnd={() => {
                                if (transitionPhase === 'fade-out') {
                                    setCurrentSlide((slide) => (slide + 1) % slides.length);
                                    setTransitionPhase('fade-in');
                                } else if (transitionPhase === 'fade-in') {
                                    setTransitionPhase('visible');
                                }
                            }}
                        />
                        {!isImageLoaded && <div className="infocards-skeleton" aria-hidden="true" />}
                    </div>
                </div>
                <div className="grid w-full grid-cols-1 px-8 pb-8 sm:grid-cols-2 lg:grid-cols-3 font-dm-sans">
                    <div className="infocard">
                        <div className={`infocard-progress${currentSlide === 0 ? ' infocard-progress-active' : ''}`}></div>
                        <div className="infocard-head">
                            <div className="infocard-icon-bg">
                                <BoxDashed className="infocard-icon" strokeWidth={2} />
                            </div>
                            <h3 className="infocard-title">AI-Powered vision</h3>
                        </div>
                        <p className="infocard-description">Automated monitoring that detects unattended tables and optimizes service response times in real time.</p>
                    </div>
                    <div className="infocard">
                        <div className={`infocard-progress${currentSlide === 1 ? ' infocard-progress-active' : ''}`}></div>
                        <div className="infocard-head">
                            <div className="infocard-icon-bg">
                                <AppWindow className="infocard-icon" strokeWidth={2} />
                            </div>
                            <h3 className="infocard-title">Centralized Management</h3>
                        </div>
                        <p className="infocard-description">Manage tables, orders, and reservations through an intuitive platform with real-time updates and alerts.</p>
                    </div>
                    <div className="infocard">
                        <div className={`infocard-progress${currentSlide === 2 ? ' infocard-progress-active' : ''}`}></div>
                        <div className="infocard-head">
                            <div className="infocard-icon-bg">
                                <Users className="infocard-icon" strokeWidth={2} />
                            </div>
                            <h3 className="infocard-title">Public platform</h3>
                        </div>
                        <p className="infocard-description">Discover restaurants, check availability, and book your next dining experience from anywhere.</p>
                    </div>
                </div>
            </div>
        </section>
    )
}
export default InfoCards;