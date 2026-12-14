import { Icons } from "@/components/icons";
import { HOME_SERVICE_LINKS, SERVER_MAP_SIMULATION_LINKS } from "@/lib/home-links";
import type { PortfolioData } from "./schema";
import {
  BookOpenIcon,
  FileSearchIcon,
  HomeIcon,
  MailIcon,
  TerminalIcon,
} from "lucide-react";

const SOURCE_URL = "https://github.com/yw7148/youngwon-frontend";
const GITHUB_URL = "https://github.com/yw7148";
const EMAIL_URL = "mailto:youngwon@youngwon.me";

export const portfolioKo = {
  name: "영원",
  initials: "YW",
  url: "https://youngwon.me",
  location: "대한민국 서울",
  locationLink: "https://www.google.com/maps/place/Seoul",
  description:
    "해결할 문제를 정의하고, 그에 맞는 설계 기준을 세우는 Kotlin/Spring 백엔드 엔지니어입니다.",
  summary: [
    "당연한 일이 당연하게 이루어지도록",
    "복잡한 문제를 풀어, 더 단순한 경험을 만듭니다.",
  ],
  labels: {
    about: "소개",
    experience: "경력",
    strength: "강점",
    services: "운영 중인 서비스",
    servicesDescription: "직접 운영하는 서비스에서 기술 글, 개발 기록, 이력서 대조를 만나보세요.",
    visitService: "홈 바로가기",
    serverMapSimulationsTitle: "DevHub 서버 지도 · 과거 프로젝트",
    serverMapSimulationsBadge: "모의 체험",
    serverMapSimulationsDescription:
      "운영 서비스가 아닌 과거 프로젝트 두 곳은 DevHub 서버 지도의 모의 체험으로 둘러볼 수 있습니다.",
    openSimulation: "모의 체험",
    readArticle: "글 읽기",
    writing: "대표 기술 글",
    writingDescription: "실제 프로젝트에서 마주한 문제와 설계·검증 과정을 담은 글입니다.",
    blog: "블로그에서 더 읽기",
    skills: "핵심 스택",
    contact: "Contact",
    contactTitle: "안정적인 시스템을 함께 만들고 싶다면",
    contactDescription:
      "서비스의 요구사항과 제약부터 함께 고민하고 싶다면 이메일로 연락해 주세요.",
    localeToggle: "English",
  },
  navbar: [
    { href: "/", icon: HomeIcon, label: "홈" },
    { href: "/#writing", icon: BookOpenIcon, label: "글" },
    { href: "/#contact", icon: MailIcon, label: "연락" },
  ],
  contact: {
    email: "youngwon@youngwon.me",
    social: {
      GitHub: {
        name: "GitHub",
        url: GITHUB_URL,
        icon: Icons.github,
        navbar: true,
      },
      Email: {
        name: "Email",
        url: EMAIL_URL,
        icon: Icons.email,
        navbar: true,
      },
      Source: {
        name: "Source",
        url: SOURCE_URL,
        icon: Icons.globe,
        navbar: true,
      },
    },
  },
  skills: [
    { name: "Kotlin", icon: "/assets/img/skills/Kotlin-Dark.svg" },
    { name: "Java", icon: "/assets/img/skills/Java-Dark.svg" },
    { name: "Spring Boot", icon: "/assets/img/skills/Spring-Dark.svg" },
    { name: "Python", icon: "/assets/img/skills/Python-Dark.svg" },
    { name: "FastAPI", icon: "/assets/img/skills/FastAPI.svg" },
    { name: "Redis", icon: "/assets/img/skills/Redis-Dark.svg" },
    { name: "Kafka", icon: "/assets/img/skills/Kafka.svg" },
    { name: "RabbitMQ", icon: "/assets/img/skills/RabbitMQ-Dark.svg" },
    { name: "PostgreSQL", icon: "/assets/img/skills/PostgreSQL-Dark.svg" },
    { name: "MySQL", icon: "/assets/img/skills/MySQL-Dark.svg" },
    { name: "Docker", icon: "/assets/img/skills/Docker.svg" },
    { name: "Kubernetes", icon: "/assets/img/skills/Kubernetes.svg" },
    { name: "Terraform" },
    { name: "OCI" },
  ],
  experience: [
    {
      company: "Socra AI (Riiid)",
      role: "백엔드 엔지니어",
      period: "2025.01 – 현재",
      focus: "Santa TOEFL 학습·추천, 결제 및 인증",
      description: "데이터 엔지니어, 프론트엔드 개발자와 Santa TOEFL 출시를 준비하며 학습·추천 백엔드를 구현했습니다. 결제와 인증 흐름도 설계했습니다.",
      strength: "서버 간 책임을 나누고, 전환 후에도 기존 사용자의 학습·결제 흐름이 이어지는지 검증합니다.",
    },
    {
      company: "CJ제일제당",
      role: "IT 개발 연구원",
      period: "2022.01 – 2024.12",
      focus: "AI·데이터 분석 플랫폼, 레거시 재개발",
      description: "화면 개발부터 API와 배포 환경까지 맡았습니다. AI·데이터 사이언스 팀의 분석 플랫폼을 구축하고, 기획팀·실사용자와 요구사항을 다시 정리해 레거시 서비스도 재개발했습니다.",
      strength: "데이터 특성에 맞춰 조회 방식을 설계합니다. Elasticsearch 인덱싱으로 부분 문자열 검색을 약 20초에서 0.7초 수준으로 줄였습니다.",
    },
    {
      company: "SolidIT",
      role: "백엔드·3D 그래픽스 엔지니어 (파트타임)",
      period: "2020.12 – 2021.12",
      focus: "인증 정보 관리 API, AWS 운영 환경",
      description: "프론트엔드 개발자와 인증 정보 관리 도구를 만들며 Spring Boot API와 AWS 운영 환경을 구축했습니다.",
      strength: "서비스 초기부터 배포 자동화와 예외 모니터링을 함께 구성해 운영에 필요한 기반을 마련합니다.",
    },
  ],
  services: [
    {
      title: "Blog",
      href: HOME_SERVICE_LINKS.blog,
      description: "백엔드 설계, 데이터 일관성, 운영과 성능을 다루는 기술 글을 읽을 수 있습니다.",
      icon: BookOpenIcon,
    },
    {
      title: "DevHub",
      href: HOME_SERVICE_LINKS.devhub,
      description: "공개 개발 작업에서 발견한 문제, 결정한 이유와 검증 결과를 둘러볼 수 있습니다.",
      icon: TerminalIcon,
    },
    {
      title: "HIRO",
      href: HOME_SERVICE_LINKS.hiro.ko,
      description: "이력서와 채용 요건을 대조하고, 판단 근거와 예상 면접 질문을 확인할 수 있습니다.",
      icon: FileSearchIcon,
      ctaLabel: "서비스 열기",
    },
  ],
  serverMapSimulations: [
    {
      id: "concert-reservation",
      title: "콘서트 예약",
      href: SERVER_MAP_SIMULATION_LINKS.concertReservation,
      description: "과거 콘서트 예약 프로젝트의 요청 흐름을 서버 지도에서 모의 체험합니다.",
    },
    {
      id: "danjine",
      title: "단지네",
      href: SERVER_MAP_SIMULATION_LINKS.danjine,
      description: "과거 스마트 아파트 프로젝트 구성을 서버 지도에서 모의 체험합니다.",
    },
  ],
  writing: [
    {
      id: "payment-migration",
      label: "결제 데이터를 다 옮기면, 마이그레이션은 끝난 걸까?",
      href: "https://blog.youngwon.me/posts/payment-migration/",
      description: "기존 결제 데이터의 식별 기준을 정하고, 이전 중 사용자 권한과 갱신 흐름을 지킨 과정입니다.",
    },
    {
      id: "recommendation-v2",
      label: "점수 체계가 바뀌었다. 그럼 과거 리포트는...?",
      href: "https://blog.youngwon.me/posts/toefl-recommendation-v2-migration/",
      description: "TOEFL 추천을 점수 중심으로 개편하면서 과거 리포트의 의미와 신규 추천의 필수 조건을 지킨 이야기입니다.",
    },
    {
      id: "transaction-boundaries-and-events",
      label: "트랜잭션을 나눴더니 이벤트는 데이터를 잃었다.",
      href: "https://blog.youngwon.me/posts/transaction-boundaries-and-events/",
      description: "트랜잭션 경계를 변경하며 발견한 이벤트 실행 시점과 데이터 가시성 문제를 다룹니다.",
    },
  ],
} satisfies PortfolioData;
