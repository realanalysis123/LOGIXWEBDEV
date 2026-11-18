import { useEffect, useRef, useState } from "react";

export interface PublicReviewItem {
  ulasan_id: number;
  nama_tampilan: string | null;
  star_rating: number;
  ulasan: string;
  tanggal_ulasan: string;
}

interface ReferenceLandingPageProps {
  onJoinUs: (initialMode?: "login" | "register") => void;
  publicReviews?: PublicReviewItem[];
}

interface TestimonialSlide {
  quote: string;
  name: string;
  meta: string;
  avatar: string;
  rating: number;
}

const DEFAULT_TESTIMONIALS: TestimonialSlide[] = [
  {
    quote:
      "Before joining LOGIX, Calculus felt overwhelming. My tutor broke down every theorem into intuitive steps, and I finally understood why the formulas work instead of just memorizing them for exams.",
    name: "Nadia Putri",
    meta: "PPKU Student · Calculus & Physics",
    avatar:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=240&q=80",
    rating: 5,
  },
  {
    quote:
      "The flexible session times made a huge difference for my busy lab schedule. Being able to book 120-minute evening sessions with a learning partner who truly listens boosted my confidence.",
    name: "Rizky Pratama",
    meta: "Departmental Course · Statistical Methods",
    avatar:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=240&q=80",
    rating: 5,
  },
  {
    quote:
      "LOGIX modules are super structured and easy to review before midterms. The No-Judging Zone culture is real, so I never felt hesitant to ask basic questions during group classes.",
    name: "Alya Rahmawati",
    meta: "PPKU Student · General Chemistry",
    avatar:
      "https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=240&q=80",
    rating: 5,
  },
  {
    quote:
      "Studying departmental courses with peers in Focus Class kept me consistent all semester. Our tutor guided us through tough problem sets step by step until everyone in the group understood.",
    name: "Dimas Mahendra",
    meta: "Departmental Course · Engineering Mathematics",
    avatar:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=240&q=80",
    rating: 5,
  },
  {
    quote:
      "Whether online via Zoom or offline at campus study spots, the quality of explanation is always top-notch. My grades improved significantly and studying feels much less stressful now.",
    name: "Salsabila Zahra",
    meta: "PPKU Student · Introductory Economics",
    avatar:
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=240&q=80",
    rating: 5,
  },
  {
    quote:
      "The practice problems in the LOGIX module matched the exact depth of our university exams. Having a tutor who acts as a learning partner helped me build a much stronger study strategy.",
    name: "Fajar Nugroho",
    meta: "Departmental Course · Differential Equations",
    avatar:
      "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&w=240&q=80",
    rating: 5,
  },
];

const LEARNING_MOMENTS = [
  {
    cls: "h-tall",
    label: "01 · Interactive classroom smartboard session",
    src: "/photos/logix-moment-smartboard-class.jpg",
    pos: "center 82%",
  },
  {
    cls: "h-med",
    label: "02 · Study session with iPad and whiteboard",
    src: "/photos/logix-moment-ipad-whiteboard.jpg",
    pos: "center 35%",
  },
  {
    cls: "h-med",
    label: "03 · Interactive online Zoom session",
    src: "/photos/logix-online-zoom-1.jpg",
    pos: "center center",
  },
  {
    cls: "h-tall",
    label: "04 · Matrix discussion at Departemen",
    src: "/photos/logix-moment-matrix-thumbsup.jpg",
    pos: "center 30%",
  },
  {
    cls: "h-tall",
    label: "05 · Collaborative peer tutoring",
    src: "/photos/logix-moment-departemen-pair.jpg",
    pos: "center 35%",
  },
  {
    cls: "h-med",
    label: "06 · Collaborative evening study session",
    src: "/photos/logix-evening-collaborative.jpg",
    pos: "center 55%",
  },
  {
    cls: "h-med",
    label: "07 · Campus learning partners",
    src: "/photos/logix-moment-campus-corridor.jpg",
    pos: "center 30%",
  },
  {
    cls: "h-tall",
    label: "08 · Live online Zoom class",
    src: "/photos/logix-online-zoom-2.jpg",
    pos: "center top",
  },
];

const FAQ_ITEMS = [
  {
    q: "1. What is LOGIX?",
    a: "LOGIX is a tutoring platform that helps university students understand complex subjects through structured, interactive, and personalized learning sessions for both first-year PPKU/PKU courses and advanced Departmental courses.",
  },
  {
    q: "2. What programs are available at LOGIX?",
    a: "We offer two main programs: Focus Class (1 topic per 2-hour session to solidify concepts and practice) and Regular Class (2–3 topics per session for fast comprehension).",
  },
  {
    q: "3. What is the difference between Focus Class and Regular Class?",
    a: "Focus Class covers 1 topic per 2-hour session to strengthen both conceptual understanding and problem-solving practice, while Regular Class covers 2–3 topics per session, ideal for fast comprehension.",
  },
  {
    q: "4. Are classes conducted online or offline?",
    a: "Both options are available. You can choose offline face-to-face sessions or online interactive classes depending on your preference.",
  },
  {
    q: "5. Do students receive learning materials?",
    a: "Yes. Every student receives a dedicated LOGIX learning module containing concept summaries, examples, and practice questions.",
  },
  {
    q: "6. Can I study alone or with friends?",
    a: "Both are possible. You can join private (1-on-1) sessions or study in a small group with your friends.",
  },
  {
    q: "7. How long is each learning session?",
    a: "Each session typically lasts 120 minutes, giving enough time for concept explanation, practice, and discussion.",
  },
  {
    q: "8. Can I choose my own schedule and topic?",
    a: "Yes, especially in Regular Class. You can request the topic you want to learn and adjust the schedule based on availability.",
  },
  {
    q: "9. Who are the tutors at LOGIX?",
    a: "Our tutors are selected high-achieving students and experienced teaching assistants who have strong academic backgrounds and the ability to explain concepts clearly and patiently.",
  },
  {
    q: "10. What if I still don't understand the material during class?",
    a: "LOGIX applies a No-Judging Zone culture where you are always encouraged to ask questions until you truly understand.",
  },
  {
    q: "11. How do I get the 10% discount?",
    a: "Simply share a photo from your LOGIX session on Instagram Story, tag @logix_edu, and show it when booking your next class.",
  },
  {
    q: "12. How do I register or book a class?",
    a: "Click the 'Join Us' or 'Get Started' button on this website to sign in or create your student account, or contact our team directly via WhatsApp.",
  },
];

export function ReferenceLandingPage({
  onJoinUs,
  publicReviews = [],
}: ReferenceLandingPageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const testiScrollRef = useRef<HTMLDivElement | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIndices, setOpenFaqIndices] = useState<number[]>([0]);

  const slides: TestimonialSlide[] =
    publicReviews.length > 0
      ? [
          ...publicReviews.map((rev, i) => ({
            quote: rev.ulasan,
            name: rev.nama_tampilan || "LOGIX Student",
            meta: "Verified LOGIX Learner",
            avatar: DEFAULT_TESTIMONIALS[i % DEFAULT_TESTIMONIALS.length].avatar,
            rating: rev.star_rating,
          })),
          ...DEFAULT_TESTIMONIALS,
        ].slice(0, 6)
      : DEFAULT_TESTIMONIALS;

  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;
    const elements = Array.from(container.querySelectorAll<HTMLElement>(".ref-reveal"));
    if (!("IntersectionObserver" in window)) {
      elements.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  function toggleFaq(index: number) {
    setOpenFaqIndices((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index],
    );
  }

  return (
    <div className="ref-landing-root" ref={rootRef}>
      {/* STICKY NAVBAR */}
      <header className="ref-nav">
        <div className="ref-container ref-nav-inner">
          <a href="#home" className="ref-brand" aria-label="LOGIX Education Home">
            <img src="/logix-nav-logo.png" alt="LOGIX Education" />
          </a>

          <nav className="ref-nav-links" aria-label="Primary Navigation">
            <a href="#home">Home</a>
            <a href="#about">About</a>
            <a href="#programs">Programs</a>
            <a href="#discount">Discount</a>
            <a href="#testimonials">Testimonials</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="ref-nav-cta">
            <button
              type="button"
              className="ref-btn ref-btn-primary ref-btn-sm"
              onClick={() => onJoinUs("login")}
            >
              Join Us
            </button>
            <button
              type="button"
              className="ref-burger"
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              <span />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="ref-mobile-menu">
            <a href="#home" onClick={() => setMobileMenuOpen(false)}>
              Home
            </a>
            <a href="#about" onClick={() => setMobileMenuOpen(false)}>
              About
            </a>
            <a href="#programs" onClick={() => setMobileMenuOpen(false)}>
              Programs
            </a>
            <a href="#discount" onClick={() => setMobileMenuOpen(false)}>
              Discount
            </a>
            <a href="#testimonials" onClick={() => setMobileMenuOpen(false)}>
              Testimonials
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)}>
              FAQ
            </a>
            <button
              type="button"
              className="ref-btn ref-btn-primary ref-mobile-join"
              onClick={() => {
                setMobileMenuOpen(false);
                onJoinUs("login");
              }}
            >
              Join Us
            </button>
          </div>
        )}
      </header>

      {/* 1. HERO */}
      <section className="ref-hero" id="home">
        <div className="ref-container ref-hero-grid">
          <div className="ref-hero-enter-left">
            <h1 className="ref-hero-title-anim">
              Make Complex Topics <span className="ref-accent">Simple</span> with LOGIX.
            </h1>
            <p className="ref-lead ref-hero-lead-anim">
              Personalized tutoring designed to help university students truly understand
              their courses, not just memorize formulas.
            </p>
            <div className="ref-hero-actions ref-hero-actions-anim">
              <button
                type="button"
                className="ref-btn ref-btn-primary"
                onClick={() => onJoinUs("login")}
              >
                Get Started
                <svg className="ref-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </button>
              <a
                href="https://wa.me/6281772329978"
                target="_blank"
                rel="noopener noreferrer"
                className="ref-btn ref-btn-outline-light"
              >
                Contact Us
              </a>
            </div>
          </div>

          <div className="ref-hero-visual ref-hero-enter-right">
            <div className="ref-hero-photos">
              <div className="ref-photo-slot ref-slot-1">
                <img
                  src="/photos/logix-moment-smartboard-class.jpg"
                  alt="Interactive classroom smartboard tutoring session at LOGIX"
                  style={{ objectPosition: "38% 72%" }}
                />
              </div>
              <div className="ref-photo-slot ref-slot-2">
                <img
                  src="/photos/logix-community-happy.jpg"
                  alt="Smiling and enthusiastic LOGIX students and tutors"
                  style={{ objectPosition: "center 35%" }}
                />
              </div>
              <div className="ref-photo-slot ref-slot-3">
                <img
                  src="/photos/logix-moment-economics-table.jpg"
                  alt="LOGIX personalized economics study session at campus"
                  style={{ objectPosition: "center 38%" }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. ABOUT */}
      <section className="ref-section" id="about">
        <div className="ref-container">
          <div className="ref-about-top">
            <div className="ref-about-photos ref-reveal">
              <div className="ref-p1">
                <img
                  src="/photos/logix-tutors-portrait.jpg"
                  alt="LOGIX university tutors in alma mater blazers"
                  style={{ objectPosition: "center 20%" }}
                />
              </div>
              <div className="ref-p2">
                <img
                  src="/photos/logix-tutors-white.jpg"
                  alt="LOGIX tutoring team in white studio attire"
                  style={{ objectPosition: "center 15%" }}
                />
              </div>
            </div>

            <div className="ref-about-copy ref-reveal ref-delay-1">
              <span className="ref-eyebrow">About LOGIX</span>
              <h2 className="ref-h2">
                More Than Just Tutoring. A Better Way to Learn.
              </h2>
              <p className="ref-lead">
                LOGIX is an education platform dedicated to helping university students,
                for both first year PPKU students taking foundational courses and advanced
                year students tackling Departmental subjects, master challenging material
                through structured, engaging, and personalized learning.
              </p>
              <p className="ref-lead">
                Instead of focusing on memorization, we emphasize deep conceptual
                understanding and practical problem solving skills.
              </p>
              <p className="ref-lead">
                With supportive tutors, interactive sessions, and tailored learning
                modules, LOGIX creates a comfortable environment where students feel
                confident to ask questions, make mistakes, and grow academically.
              </p>
            </div>
          </div>

          <span className="ref-eyebrow ref-reveal">Our learning philosophy</span>
          <div className="ref-philosophy-steps">
            <div className="ref-step ref-step-understand ref-reveal ref-delay-1">
              <span className="ref-num">01</span>
              <h3>Understand</h3>
              <p>
                Build a strong foundation by understanding concepts rather than simply
                memorizing formulas.
              </p>
            </div>
            <div className="ref-step ref-step-practice ref-reveal ref-delay-2">
              <span className="ref-num">02</span>
              <h3>Practice</h3>
              <p>
                Strengthen your knowledge through guided exercises, discussions, and real
                problem-solving.
              </p>
            </div>
            <div className="ref-step ref-step-improve ref-reveal ref-delay-3">
              <span className="ref-num">03</span>
              <h3>Improve</h3>
              <p>
                Continuously evaluate your progress, identify areas for improvement, and
                grow with confidence.
              </p>
            </div>
          </div>

          <div className="ref-module-banner ref-reveal">
            <div>
              <span className="ref-eyebrow ref-eyebrow-light">Included in every class</span>
              <h3>Every student gets their own learning module.</h3>
              <p>
                Designed by LOGIX tutors with concise concept summaries, worked examples,
                and curated practice problems you can keep and review anytime.
              </p>
            </div>
            <div className="ref-mod-photo">
              <div className="ref-mod-fan" aria-label="LOGIX learning modules">
                <div className="ref-mod-card is-left-3">
                  <img
                    src="/modules/modul-teori-peluang.jpg"
                    alt="Modul LOGIX Teori Peluang"
                    loading="lazy"
                  />
                </div>
                <div className="ref-mod-card is-left-2">
                  <img
                    src="/modules/modul-statistika-regresi.jpg"
                    alt="Modul LOGIX Statistika dan Analisis Data"
                    loading="lazy"
                  />
                </div>
                <div className="ref-mod-card is-left-1">
                  <img
                    src="/modules/modul-matematika-logis.jpg"
                    alt="Modul LOGIX Matematika Berpikir Logis"
                    loading="lazy"
                  />
                </div>
                <div className="ref-mod-card is-center">
                  <img
                    src="/modules/modul-kalkulus-1.jpg"
                    alt="Modul LOGIX Kalkulus 1"
                    loading="lazy"
                  />
                </div>
                <div className="ref-mod-card is-right-1">
                  <img
                    src="/modules/modul-ekonomi-dasar.jpg"
                    alt="Modul LOGIX Ekonomi Dasar"
                    loading="lazy"
                  />
                </div>
                <div className="ref-mod-card is-right-2">
                  <img
                    src="/modules/modul-metode-statistika.jpg"
                    alt="Modul LOGIX Metode Statistika"
                    loading="lazy"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. LEARNING MOMENTS */}
      <section className="ref-section ref-moments" id="moments">
        <div className="ref-container">
          <div className="ref-moments-head ref-reveal">
            <div>
              <span className="ref-eyebrow">Our learning moments</span>
              <h2 className="ref-h2">Every Lesson Has a Story.</h2>
            </div>
            <p className="ref-lead">
              Real moments from our offline and online sessions capturing focus,
              collaboration, and growth.
            </p>
          </div>

          <div className="ref-masonry">
            {LEARNING_MOMENTS.map((item, idx) => (
              <div
                className={`ref-m-item ${item.cls} ref-reveal ref-delay-${(idx % 4) + 1}`}
                key={item.src}
              >
                <img
                  src={item.src}
                  alt="LOGIX learning moment"
                  loading="lazy"
                  style={{ objectPosition: item.pos }}
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. DISCOUNT */}
      <section className="ref-section ref-discount" id="discount">
        <div className="ref-container">
          <div className="ref-discount-hero">
            <div className="ref-reveal">
              <span className="ref-eyebrow">Special discount</span>
              <h2>Your Learning Journey Deserves a Little Reward!</h2>
              <div className="ref-big-pct">
                <span className="ref-big-num">10%</span>
                <span className="ref-big-off">OFF</span>
              </div>
              <h3 className="ref-discount-subhead">
                Get 10% OFF Your Next Learning Session!
              </h3>
              <p className="ref-sub">
                Share your learning experience with LOGIX and enjoy an exclusive discount
                on your next session.
              </p>
            </div>

            <div className="ref-ig-wrap ref-reveal ref-delay-2">
              <div className="ref-ig-mockup" aria-label="Instagram Story preview">
                <div className="ref-ig-screen">
                  <div className="ref-ig-bars" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="ref-ig-user">
                    <span className="ref-ava" aria-hidden="true" />
                    <span>[your_name]</span>
                    <span className="ref-ig-time">Just now</span>
                  </div>
                  <div className="ref-ig-placeholder">
                    <div className="ref-ig-ph-label">Photo placeholder</div>
                    <div className="ref-ig-ph-title">Your learning moment</div>
                  </div>
                  <div className="ref-ig-tag">Learning with @logix_edu</div>
                  <div className="ref-ig-bottom">
                    <span className="ref-ig-reply">Send message</span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      width="26"
                      height="26"
                      fill="none"
                      stroke="#fff"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 20s-7-4.4-9-9.2C1.8 7.6 3.7 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.3 0 5.2 3.1 4 6.3C19 15.6 12 20 12 20z" />
                    </svg>
                  </div>
                </div>
                <div className="ref-ig-sticker" aria-hidden="true">
                  10%
                  <br />
                  OFF
                </div>
              </div>
            </div>
          </div>

          <span className="ref-eyebrow ref-reveal">Terms &amp; Conditions</span>
          <div className="ref-steps-4">
            <div className="ref-t-step ref-reveal ref-delay-1">
              <span className="ref-n">1</span>
              <h4>Document your learning session</h4>
              <p>
                Upload a photo or video from your study session with LOGIX to your Instagram
                Story, along with your impressions, a message, a testimonial, or any note
                for LOGIX.
              </p>
            </div>
            <div className="ref-t-step ref-reveal ref-delay-2">
              <span className="ref-n">2</span>
              <h4>Follow LOGIX on Instagram</h4>
              <p>Follow our Instagram account: @logix_edu.</p>
            </div>
            <div className="ref-t-step ref-reveal ref-delay-3">
              <span className="ref-n">3</span>
              <h4>Tag or mention LOGIX in your story</h4>
              <p>Mention @logix_edu in your Instagram Story.</p>
            </div>
            <div className="ref-t-step ref-reveal ref-delay-4">
              <span className="ref-n">4</span>
              <h4>Make sure LOGIX can view your story</h4>
              <p>Your story must stay available for a full 24 hours.</p>
            </div>
          </div>

          <div className="ref-conds ref-reveal">
            <h4>How to Redeem</h4>
            <ul>
              <li>Instagram account must not be private (or proof must be shown via screenshot).</li>
              <li>Message our admin to receive your unique 10% referral code (1 code discounts 1 participant seat; groupmates can combine their own codes).</li>
              <li>Cannot be combined with other promotions unless stated otherwise.</li>
            </ul>
          </div>

          <div className="ref-discount-cta ref-reveal">
            <button
              type="button"
              className="ref-btn ref-btn-primary"
              onClick={() => onJoinUs("login")}
            >
              Claim 10% OFF &amp; Book Next Session
              <svg className="ref-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* 5. TESTIMONIALS (Horizontal Scroll Left-Right without Arrows) */}
      <section className="ref-section ref-testimonials" id="testimonials">
        <div className="ref-container">
          <div className="ref-testi-head ref-reveal">
            <div>
              <span className="ref-eyebrow">Student testimonials</span>
              <h2 className="ref-h2">Real Stories. Real Progress.</h2>
              <p className="ref-lead">
                Hear directly from students who have experienced learning with LOGIX.
              </p>
            </div>
            <span className="ref-testi-scroll-hint">Swipe or scroll sideways →</span>
          </div>

          <div
            className="ref-testi-scroller ref-reveal ref-delay-1"
            ref={testiScrollRef}
            aria-label="Student testimonials horizontal scroll"
          >
            {slides.map((slide, idx) => (
              <article className="ref-t-card" key={`${slide.name}-${idx}`}>
                <div>
                  <div className="ref-stars" aria-label={`${slide.rating} out of 5 stars`}>
                    {"★".repeat(slide.rating)}
                  </div>
                  <p className="ref-quote">“{slide.quote}”</p>
                </div>
                <div className="ref-t-person">
                  <div className="ref-name">{slide.name}</div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6. PROGRAMS */}
      <section className="ref-section" id="programs">
        <div className="ref-container">
          <div className="ref-programs-head ref-reveal">
            <span className="ref-eyebrow">Our programs</span>
            <h2 className="ref-h2">Find Your Way to Learn.</h2>
            <p className="ref-lead">
              Choose the learning program that matches your goals and study rhythm.
            </p>
          </div>

          <div className="ref-prog-grid">
            <div className="ref-prog-card ref-weekly ref-reveal ref-delay-1">
              <span className="ref-prog-badge">Deep &amp; focused</span>
              <h3>Focus Class</h3>
              <p className="ref-sub">
                An intensive session designed to solidify both conceptual understanding
                and practice problems in depth.
              </p>
              <ul className="ref-prog-list">
                <li>1 topic per session</li>
                <li>Strengthens concepts &amp; guided practice in a 2-hour session</li>
                <li>Deep concept breakdown + step-by-step problem solving</li>
                <li>Plenty of time for Q&amp;A and drilling tricky question types</li>
                <li>Available for private (1-on-1) or small group learning</li>
              </ul>
              <button
                type="button"
                className="ref-btn ref-btn-primary"
                onClick={() => onJoinUs("login")}
              >
                Explore Focus Class
                <svg className="ref-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            <div className="ref-prog-card ref-regular ref-reveal ref-delay-2">
              <span className="ref-prog-badge">Fast &amp; flexible</span>
              <h3>Regular Class</h3>
              <p className="ref-sub">
                A flexible tutoring program tailored for quick understanding across
                multiple topics in one session.
              </p>
              <ul className="ref-prog-list">
                <li>2–3 topics per session</li>
                <li>Ideal for fast comprehension &amp; catching up on coursework</li>
                <li>Flexible scheduling based on your availability</li>
                <li>Suitable for quizzes, assignments, or exam prep</li>
                <li>Available for private or group learning</li>
              </ul>
              <button
                type="button"
                className="ref-btn ref-btn-navy"
                onClick={() => onJoinUs("login")}
              >
                Explore Regular Class
                <svg className="ref-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FLEXIBLE LEARNING OPTIONS */}
      <section className="ref-section ref-mode-section" id="learning-options">
        <div className="ref-container">
          <div className="ref-programs-head ref-reveal">
            <span className="ref-eyebrow">Flexible learning options</span>
            <h2 className="ref-h2">Learn Your Way. Anywhere.</h2>
            <p className="ref-lead">
              LOGIX provides both offline and online learning formats to suit your comfort
              and schedule.
            </p>
          </div>

          <div className="ref-mode-grid">
            <div className="ref-mode-card ref-reveal ref-delay-1">
              <div className="ref-mode-photo">
                <img
                  src="/photos/logix-plaza-fisika.jpg"
                  alt="Offline face-to-face learning session at Plaza Fisika"
                  loading="lazy"
                  style={{ objectPosition: "center 38%" }}
                />
                <span className="ref-mode-tag">Offline Learning</span>
              </div>
              <div className="ref-mode-body">
                <h3>Learn Together, Grow Together.</h3>
                <p>
                  Experience face-to-face learning in a focused and interactive environment.
                </p>
                <ul className="ref-mode-list">
                  <li>LOGIX learning module and study materials</li>
                  <li>Learn how to use tools and technology that support learning</li>
                  <li>In-person classes at IPB campus locations</li>
                  <li>Direct interaction with your tutor</li>
                </ul>
              </div>
            </div>

            <div className="ref-mode-card ref-reveal ref-delay-2">
              <div className="ref-mode-photo">
                <img
                  src="/photos/logix-online-zoom-1.jpg"
                  alt="Online interactive Zoom learning session with LOGIX"
                  loading="lazy"
                  style={{ objectPosition: "center center" }}
                />
                <span className="ref-mode-tag ref-online">Online Learning</span>
              </div>
              <div className="ref-mode-body">
                <h3>Quality Learning, Wherever You Are.</h3>
                <p>
                  Enjoy live, interactive tutoring sessions from anywhere with full
                  flexibility.
                </p>
                <ul className="ref-mode-list">
                  <li>LOGIX learning module and study materials</li>
                  <li>Learn how to use tools and technology that support learning</li>
                  <li>Join from anywhere via Zoom Meeting</li>
                  <li>Receive a recording of your learning session</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. CULTURE (REVISI 2, 3, 4 APPLIED) */}
      <section className="ref-section ref-culture" id="culture">
        <div className="ref-container">
          <div className="ref-culture-head ref-reveal">
            <div>
              <span className="ref-eyebrow">The LOGIX culture</span>
              <h2 className="ref-h2">More Than Learning. It&apos;s Our Culture.</h2>
            </div>
            <p className="ref-lead">
              Our learning environment is built on values that support every student&apos;s
              journey.
            </p>
          </div>

          <div className="ref-culture-grid-4">
            {/* Culture 01 */}
            <div className="ref-c-card ref-c1 ref-reveal ref-delay-1">
              <span className="ref-tag">01 · No-Judging Zone</span>
              <p className="ref-key">Every question matters.</p>
              <p className="ref-rest">
                Every mistake is part of learning. We create a safe and supportive
                environment where students feel comfortable expressing themselves without
                fear of being judged.
              </p>
            </div>

            {/* Culture 02 (REVISI 2: Fokus ke waktu belajar yang fleksibel) */}
            <div className="ref-c-card ref-c2 ref-reveal ref-delay-2">
              <span className="ref-tag">02 · Flexible Learning</span>
              <p className="ref-key">Flexible time that fits your schedule.</p>
              <p className="ref-rest">
                We provide flexible session times from morning to evening, making it easy
                to arrange your learning schedule around lecture hours, lab work, and
                campus activities.
              </p>
            </div>

            {/* Culture 03 */}
            <div className="ref-c-card ref-c3 ref-reveal ref-delay-3">
              <span className="ref-tag">03 · Strategic Learning</span>
              <p className="ref-key">Learn smarter, not simply harder.</p>
              <p className="ref-rest">
                We focus on effective strategies that help students understand concepts and
                solve problems efficiently.
              </p>
            </div>

            {/* Culture 04 (REVISI 3: Grow Together & REVISI 4: Culture 5 dihapus) */}
            <div className="ref-c-card ref-c4 ref-reveal ref-delay-4">
              <span className="ref-tag">04 · Grow Together</span>
              <p className="ref-key">We learn, share, and improve together.</p>
              <p className="ref-rest">
                Tutors are not just teachers, but learning partners throughout the journey.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 9. FAQ */}
      <section className="ref-section" id="faq">
        <div className="ref-container">
          <div className="ref-faq-head ref-reveal">
            <span className="ref-eyebrow">Frequently asked questions</span>
            <h2 className="ref-h2">Got Questions? We&apos;ve Got Answers.</h2>
            <p className="ref-lead">
              Find everything you need to know about learning with LOGIX.
            </p>
          </div>

          <div className="ref-faq-list ref-reveal ref-delay-1">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndices.includes(idx);
              return (
                <div
                  className={isOpen ? "ref-faq-item open" : "ref-faq-item"}
                  key={item.q}
                >
                  <button
                    type="button"
                    className="ref-faq-q"
                    aria-expanded={isOpen}
                    onClick={() => toggleFaq(idx)}
                  >
                    <span>{item.q}</span>
                    <span className="ref-icon">+</span>
                  </button>
                  <div className="ref-faq-a">
                    <div>{item.a}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="ref-faq-more ref-reveal">
            <h3>Still Have Questions?</h3>
            <p>
              Our team is ready to help you choose the right program and schedule.
            </p>
            <a
              href="https://wa.me/6281772329978"
              target="_blank"
              rel="noopener noreferrer"
              className="ref-btn ref-btn-primary"
            >
              Still Have Questions? Talk to Us.
              <svg className="ref-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </a>
          </div>
        </div>
      </section>

      {/* 10. FINAL CTA (REVISI 5: Your Growth Starts Here.) */}
      <section className="ref-final-cta" id="contact">
        <div className="ref-container ref-reveal">
          <h2>Your Growth Starts Here.</h2>
          <p className="ref-lead">
            Start learning smarter, building confidence, and achieving better academic
            results with LOGIX.
          </p>
          <div className="ref-cta-actions">
            <button
              type="button"
              className="ref-btn ref-btn-primary"
              onClick={() => onJoinUs("login")}
            >
              Join LOGIX Today
              <svg className="ref-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </button>
            <a
              href="https://wa.me/6281772329978"
              target="_blank"
              rel="noopener noreferrer"
              className="ref-btn ref-btn-outline-light"
            >
              Contact Our Team
            </a>
          </div>
        </div>
      </section>

      {/* FOOTER (Hanya Instagram di bagian Connect sesuai permintaan) */}
      <footer className="ref-footer">
        <div className="ref-container">
          <div className="ref-foot-grid">
            <div>
              <div className="ref-foot-logo">
                <img src="/logix-nav-logo.png" alt="LOGIX Education" />
              </div>
              <p className="ref-tagline">
                Making complex topics simple through personalized tutoring for university
                students.
              </p>
            </div>
            <div>
              <h5>Navigation</h5>
              <ul>
                <li>
                  <a href="#home">Home</a>
                </li>
                <li>
                  <a href="#about">About LOGIX</a>
                </li>
                <li>
                  <a href="#moments">Learning Moments</a>
                </li>
                <li>
                  <a href="#discount">10% Discount</a>
                </li>
                <li>
                  <a href="#testimonials">Testimonials</a>
                </li>
                <li>
                  <a href="#faq">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h5>Programs</h5>
              <ul>
                <li>
                  <a href="#programs">Focus Class</a>
                </li>
                <li>
                  <a href="#programs">Regular Class</a>
                </li>
                <li>
                  <a href="#learning-options">Offline Learning</a>
                </li>
                <li>
                  <a href="#learning-options">Online Learning</a>
                </li>
                <li>
                  <a href="#culture">LOGIX Culture</a>
                </li>
              </ul>
            </div>
            <div>
              <h5>Connect</h5>
              <ul className="ref-connect-list">
                <li>
                  <a
                    href="https://instagram.com/logix_edu"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ref-ig-footer-link"
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="3" width="18" height="18" rx="5" />
                      <circle cx="12" cy="12" r="4" />
                      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
                    </svg>
                    <span>Instagram: @logix_edu</span>
                  </a>
                </li>
                <li>
                  <a
                    href="https://wa.me/6281772329978"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ref-ig-footer-link"
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                    </svg>
                    <span>WhatsApp: 081772329978</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="ref-foot-bottom-strip">
          <div className="ref-container ref-foot-bottom">
            <span>© 2026 LOGIX Education. All rights reserved.</span>
            <span>Understand · Practice · Improve</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
