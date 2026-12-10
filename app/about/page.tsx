import type { Metadata } from "next";
import Image from "next/image";
import Header from "../components/Header";
import MiniFooter from "../components/MiniFooter";
import s from "./about.module.css";

export const metadata: Metadata = {
  title: "About",
  description:
    "앤드(AND) · ANTNEST DESIGN은 건축적 사고와 시공 경험을 바탕으로 삶의 방식에 맞는 주거 인테리어와 공간 설계를 제안하는 디자인 스튜디오입니다.",
  alternates: {
    canonical: "/about",
  },
  openGraph: {
    title: "About | ANTNEST DESIGN",
    description:
      "건축과 인테리어, 설계와 시공, 공간과 사람을 연결하는 앤드 · 앤트네스트디자인의 브랜드 이야기.",
    url: "https://www.antnestdesign.com/about",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "ANTNEST DESIGN About",
      },
    ],
  },
};

const copy = {
  origin: [
    "단독주택부터 대규모 복합건축까지, 다양한 건축을 경험하며 재료의 질감과 조합이 공간의 인상을 바꾸는 힘을 발견했습니다.",
    "건축에 대한 이해를 바탕으로, 그 안에서 살아갈 사람을 위한 공간을 만듭니다.",
  ],
  nest: [
    "서로 다른 공간이 유기적으로 연결되어 하나의 구조를 이루는 개미집.",
    "우리가 공간을 바라보는 방식입니다.",
  ],
  pairs: [["Architecture", "Interior."], ["Design", "Construction."], ["Space", "Life."]],
  why: [
    "건축과 인테리어, 설계와 시공, 공간과 삶.",
    "서로 다른 가치를 연결하여 하나의 공간을 만듭니다.",
  ],
} as const;

function Paragraphs({ section }: { section: "origin" | "nest" | "why" }) {
  return <div className={s.copy}>{copy[section].map(text => <p key={text}>{text}</p>)}</div>;
}

export default function AboutPage() {
  return <main className={s.page}>
    <Header />
    <article className={s.article}>
      <section className={`${s.wrap} ${s.cHero}`}>
        <div className={s.cOriginGrid}>
          <Image src="/logo.png" width={18517} height={5659} alt="AND · ANTNEST DESIGN" loading="eager" fetchPriority="high" unoptimized className={`${s.logo} ${s.cMark}`} />
          <div>
            <p className={s.label}>OUR ORIGIN</p>
            <h1 className={`${s.heading} ${s.cOriginTitle}`}><span>건축에서 발견한</span>{" "}<span>인테리어의 가능성.</span></h1>
            <Paragraphs section="origin" />
          </div>
        </div>
      </section>
      <section className={`${s.wrap} ${s.cNest}`}>
        <div className={s.cNestCopy}>
          <div><p className={s.label}>ANT NEST</p><h2 className={s.heading}>각자의 역할, 하나의 구조.</h2></div>
          <Paragraphs section="nest" />
        </div>
        <div className={s.cNameMap} aria-label="ANT NEST DESIGN, 세 단어를 연결하는 타이포그래피">
          {[["A", "NT"], ["N", "EST"], ["D", "ESIGN"]].map(([initial, rest]) => <p key={initial} className={s.cName}><span>{initial}</span>{rest}</p>)}
        </div>
      </section>
      <section className={s.cWhy}>
        <div className={s.wrap}>
          <h2 className={s.label}>WHY AND</h2>
          <div className={s.cPairs}>
            {copy.pairs.map(([left, right]) => <p key={left} className={s.pair}><span>{left}</span>{" "}<span className={s.cConnector}>AND</span>{" "}<span>{right}</span></p>)}
          </div>
          <div className={s.cClosing}><Paragraphs section="why" /><p className={s.signature}>ANTNEST DESIGN.</p></div>
        </div>
      </section>
    </article>
    <MiniFooter />
  </main>;
}
