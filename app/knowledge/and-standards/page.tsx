import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import Header from "../../components/Header";

const path = "/knowledge/and-standards";
const title = "AND STANDARD | ANTNEST DESIGN";
const description =
  "빛, 수납과 동선, 시야, 재료와 가구의 관계를 판단하는 ANTNEST DESIGN의 설계 기준을 소개합니다.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: path },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description,
    url: `https://www.antnestdesign.com${path}`,
    type: "website",
  },
};

const standards = [
  {
    number: "01",
    category: "LIGHTING",
    title: "조명은 자연광을 닮아야 합니다",
    description:
      "사람의 시선과 생활, 재료와 공간의 깊이를 기준으로 빛을 계획하는 방법을 이야기합니다.",
    href: "/knowledge/and-standards/lighting-natural-light",
    image:
      "/knowledge/and-standards/lighting-natural-light/09-dongtan-living-night-final.webp",
    width: 1448,
    height: 1086,
    alt: "계획된 빛으로 공간의 깊이를 드러낸 동탄 아파트 거실",
  },
  {
    number: "02",
    category: "STORAGE & FLOW",
    title: "수납은 생활의 흐름을 설계하는 일입니다",
    description:
      "물건의 양보다 행동의 순서와 가족의 생활을 먼저 살펴 수납과 동선의 관계를 정리합니다.",
    href: "/knowledge/and-standards/storage-flow",
    image: "/projects/cheongna-hanwha-kkumegreen-39a/07-master-bedroom-day.webp",
    width: 1672,
    height: 1125,
    alt: "침대 헤드 구조가 침실의 중심면을 만드는 청라 한화꿈에그린 침실 주간 렌더링",
  },
  {
    number: "03",
    category: "VIEW",
    title: "공간은 보이는 방식으로 경험됩니다",
    description:
      "첫 장면과 시야의 끝, 공간의 관계와 전환을 통해 공간을 바라보는 기준을 이야기합니다.",
    href: "/knowledge/and-standards/view",
    image: "/projects/cheongna-hoban-4-33a/03-living-kitchen.webp",
    width: 1672,
    height: 941,
    alt: "거실과 주방의 관계가 한 장면으로 이어지는 청라 호반4차 렌더링",
  },
  {
    number: "04",
    category: "MATERIAL / COMPOSITION",
    title: "재료는 관계 속에서 완성됩니다",
    description:
      "재료의 종류보다 중요한 것은 그 사이의 관계입니다. 위계와 비율, 반복과 경계를 통해 서로 다른 재료가 하나의 공간을 만드는 방식을 이야기합니다.",
    href: "/knowledge/and-standards/material-composition",
    image: "/projects/cheongna-halla-vivaldi/05-art-wall.webp",
    width: 1672,
    height: 941,
    alt: "빅슬랩과 우드 루버, 석재의 관계를 구성한 청라 한라비발디 거실 아트월",
  },
  {
    number: "05",
    category: "FURNITURE / BEHAVIOR",
    title: "가구는 머무는 방식을 만듭니다",
    description:
      "가구는 완성된 공간에 채워 넣는 물건이 아닙니다. 시선과 자세, 거리와 관계를 통해 사람이 어디에서 어떻게 머무를지를 만듭니다.",
    href: "/knowledge/and-standards/furniture-behavior",
    image: "/projects/cheongna-the-sharp-lakepark/02-living-room-front-night.webp",
    width: 1672,
    height: 941,
    alt: "소파와 라운지체어가 마주 보는 청라 더샵레이크파크 거실 디자인 제안",
  },
];

export default function AndStandardsPage() {
  return (
    <main className="min-h-screen bg-[#F3F0EB] text-[#4A433D]">
      <Header />
      <header className="mx-auto max-w-[1240px] px-5 pb-11 pt-36 md:px-16 md:pb-24 md:pt-48 lg:max-w-7xl lg:px-16 lg:pb-16 xl:px-16">
        <p className="text-[10px] uppercase tracking-[0.35em] text-neutral-500 md:text-xs">
          ANTNEST DESIGN
        </p>
        <h1 className="mt-6 text-4xl font-light tracking-[-0.035em] md:text-[56px]">
          AND STANDARD
        </h1>
        <a
          href="#standard-articles"
          className="mt-6 inline-block rounded-sm border-b border-[#675B56]/40 pb-1 text-[13px] leading-6 text-[#675B56] hover:border-[#675B56] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#675B56] focus-visible:ring-offset-4 focus-visible:ring-offset-[#F3F0EB] md:text-sm"
        >
          STANDARD 목록 바로 보기 ↓
        </a>
      </header>

      <section
        aria-labelledby="standard-introduction-title"
        className="mx-auto max-w-[1240px] px-5 pb-13 md:px-16 md:pb-20 lg:grid lg:max-w-7xl lg:grid-cols-[minmax(0,0.65fr)_minmax(0,1fr)] lg:gap-x-12 lg:px-16 xl:grid-cols-[minmax(0,1fr)_minmax(0,680px)] xl:gap-x-20 xl:px-16"
      >
        <h2
          id="standard-introduction-title"
          className="text-3xl font-light leading-[1.3] tracking-[-0.025em] break-keep lg:text-[38px]"
        >
          우리는 왜{" "}
          <br className="hidden lg:block" />
          인테리어를 하는가.
        </h2>
        <div className="mt-6 max-w-[680px] space-y-6 text-base leading-[30px] text-neutral-600 break-keep lg:mt-0 lg:space-y-7 lg:leading-8">
          <div className="space-y-2.5">
            <p>앞으로 7년, 혹은 10년 이상을 살아갈 집.</p>
            <p>
              우리가 적지 않은 비용을 들여 인테리어를 하는 이유는 나와 내 가족에게
              가장 잘 맞는 공간을 만들기 위해서일 것입니다.
            </p>
          </div>
          <div className="space-y-2.5">
            <p className="font-medium">
              그런데 정작 그 집을 만드는 기준은 왜 다른 사람들의 평균이어야 할까요.
            </p>
            <p>
              국민템이라 불리는 자재, 유행하는 디자인, 평당 얼마라는 가격. 가족마다
              살아가는 방식이 다른데 집을 만드는 기준은 너무나 비슷합니다.
            </p>
          </div>
          <div className="space-y-2.5">
            <p>
              우리는 비스포크라는 이름으로 가전제품 하나도 자신의 취향에 맞추려
              합니다. 그렇다면 집 전체를 우리 가족에게 맞추는 인테리어야말로 가장
              본질적인 비스포크가 아닐까요.
            </p>
          </div>
          <div className="space-y-2.5">
            <p>
              평당 가격으로 예산을 가늠할 수는 있지만, 우리 가족에게 무엇이
              필요한지까지 알 수는 없습니다. 중요한 것은 한정된 예산을 무엇을 위해,
              어디에 사용하는가입니다.
            </p>
            <p>
              자재와 시공 방법 역시 당장의 비용뿐 아니라 앞으로 오랜 시간 사용할
              공간이라는 관점에서 선택해야 합니다.
            </p>
          </div>
          <div className="space-y-2.5">
            <p>
              우리가 빛의 방향부터 재료의 질감, 가구의 깊이, 보이지 않는 곳의 시공
              방법까지 고민하는 이유는 그 선택이 누군가의 오랜 일상이 되기
              때문입니다.
            </p>
            <p className="font-medium">
              우리가 정립하고자 하는 것은 모든 집을 같은 모습으로 만드는 기준이
              아니라, 서로 다른 집을 제대로 만들기 위한 판단의 기준입니다.
            </p>
          </div>
          <div className="space-y-2.5">
            <p>
              <strong className="font-medium text-[#4A433D]">AND STANDARD.</strong>
            </p>
            <p>
              당신과 당신의 가족이 살아갈 집을 만들기 위해, 우리가 고민하는
              것들입니다.
            </p>
          </div>
        </div>
      </section>

      <section
        id="standard-articles"
        aria-label="AND STANDARD 콘텐츠 목록"
        className="mx-auto grid max-w-[1240px] scroll-mt-24 gap-16 px-5 pb-32 md:scroll-mt-28 md:px-16 md:pb-48 lg:max-w-7xl lg:grid-cols-3 lg:gap-x-8 lg:gap-y-16 lg:px-16 xl:px-16"
      >
        {standards.map((standard) => (
          <article key={standard.number} className="lg:flex">
            <Link
              href={standard.href}
              className="group block rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#675B56] focus-visible:ring-offset-4 focus-visible:ring-offset-[#F3F0EB] lg:flex lg:h-full lg:w-full lg:flex-col"
            >
              <Image
                src={standard.image}
                width={standard.width}
                height={standard.height}
                alt={standard.alt}
                sizes="(max-width: 1023px) 100vw, 33vw"
                className="aspect-[4/3] w-full object-cover lg:shrink-0"
              />
              <div className="mt-6 border-t border-[#675B56]/25 pt-5 lg:flex lg:flex-1 lg:flex-col">
                <p className="text-[10px] font-medium tracking-[0.28em] text-neutral-500 md:text-xs lg:min-h-[3em] lg:text-[10px] lg:tracking-[0.22em]">
                  AND STANDARD {standard.number} · {standard.category}
                </p>
                <h2 className="mt-4 text-2xl font-light leading-[1.3] tracking-[-0.025em] break-keep md:text-3xl lg:min-h-[2.6em] lg:text-2xl">
                  {standard.title}
                </h2>
                <p className="mt-4 max-w-[560px] text-sm leading-7 text-neutral-600 break-keep md:text-[15px] lg:text-[13px] lg:leading-6">
                  {standard.description}
                </p>
                <p className="mt-5 inline-block border-b border-[#675B56]/40 pb-1 text-sm transition-colors group-hover:border-[#675B56] md:text-base lg:mt-auto lg:self-start lg:pt-5 lg:text-[13px]">
                  STANDARD {standard.number} 읽기 →
                </p>
              </div>
            </Link>
          </article>
        ))}
      </section>
    </main>
  );
}
