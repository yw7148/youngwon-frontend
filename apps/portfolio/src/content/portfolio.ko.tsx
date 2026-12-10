import { Icons } from "@/components/icons";
import type { PortfolioData } from "./schema";
import {
  BookOpenIcon,
  BriefcaseBusinessIcon,
  HomeIcon,
  MailIcon,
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
  summary:
    "Kotlin과 Spring으로 백엔드를 개발합니다. 시스템 간 데이터 흐름과 책임을 설계하고, 변경 이후에도 기존 사용자가 서비스를 이어갈 수 있는지 확인합니다.",
  avatarUrl: "https://assets.youngwon.me/portfolio/youngwon.634abc7de15685835b60d0499e7ca9121018e71cfcef003f876e791da4ec2c58.png",
  labels: {
    about: "소개",
    experience: "경력",
    strength: "강점",
    cases: "대표 프로젝트 사례",
    role: "맡은 역할",
    problem: "문제와 제약",
    decision: "선택과 판단",
    outcome: "결과와 검증",
    writing: "기술적 고민과 문제 해결",
    writingDescription: "프로젝트에서 만난 질문을 더 작은 단위로 파고들고, 설계의 선택과 한계를 기록합니다.",
    blog: "블로그에서 더 읽기",
    projects: "공개 운영 프로젝트",
    projectsDescription: "직접 구성하고 운영하는 인프라와 공개 결과물입니다.",
    skills: "핵심 스택",
    contact: "Contact",
    contactTitle: "안정적인 시스템을 함께 만들고 싶다면",
    contactDescription:
      "서비스의 요구사항과 제약부터 함께 고민하고 싶다면 이메일로 연락해 주세요.",
    localeToggle: "English",
  },
  navbar: [
    { href: "/", icon: HomeIcon, label: "홈" },
    { href: "/#projects", icon: BriefcaseBusinessIcon, label: "프로젝트" },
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
      description: "데이터 엔지니어, 프론트엔드 개발자와 Santa TOEFL 출시를 준비하며 학습·추천 백엔드를 구현했습니다. 결제와 인증 흐름도 설계했습니다.",
      strength: "서버 간 책임을 나누고, 전환 후에도 기존 사용자의 학습·결제 흐름이 이어지는지 검증합니다.",
    },
    {
      company: "CJ제일제당",
      role: "IT 개발 연구원",
      period: "2022.01 – 2024.12",
      description: "화면 개발부터 API와 배포 환경까지 맡았습니다. AI·데이터 사이언스 팀의 분석 플랫폼을 구축하고, 기획팀·실사용자와 요구사항을 다시 정리해 레거시 서비스도 재개발했습니다.",
      strength: "데이터 특성에 맞춰 조회 방식을 설계합니다. Elasticsearch 인덱싱으로 부분 문자열 검색을 약 20초에서 0.7초 수준으로 줄였습니다.",
    },
    {
      company: "SolidIT",
      role: "백엔드·3D 그래픽스 엔지니어 (파트타임)",
      period: "2020.12 – 2021.12",
      description: "프론트엔드 개발자와 인증 정보 관리 도구를 만들며 Spring Boot API와 AWS 운영 환경을 구축했습니다.",
      strength: "서비스 초기부터 배포 자동화와 예외 모니터링을 함께 구성해 운영에 필요한 기반을 마련합니다.",
    },
  ],
  featuredCase: {
    id: "payment-migration",
    title: "결제 데이터 마이그레이션",
    context: "Socra AI · Santa",
    role: "기존 결제 데이터 분석, 식별키 선정, 이전 실행과 상태 추적, 서비스 결제 연동 변경을 맡았습니다.",
    problem: "과거 결제 데이터에는 새 시스템에서 주문을 식별할 정보가 부족했습니다. 이전 후에도 갱신·취소·환불 이벤트가 기존 주문에 연결돼야 했습니다.",
    decision: "구독과 개별 결제의 식별키를 따로 정하고, 데이터 이전과 서비스 반영 상태를 나눠 기록했습니다. 전환 중에도 기존 사용자 이용 권한을 유지했습니다.",
    outcome: "두 서버의 정산 결과를 대조하고 갱신 이벤트를 추적했습니다. 식별키를 확정하기 어려웠던 구독 19건은 실제 갱신 시점에 확인해 보정했습니다.",
    technologies: ["Kotlin", "Spring Boot", "Python", "Data Migration"],
    article: {
      label: "결제 마이그레이션 글 읽기",
      href: "https://blog.youngwon.me/posts/payment-migration/",
    },
  },
  relatedCase: {
    id: "recommendation-v2",
    label: "TOEFL 추천학습 개편",
    href: "https://blog.youngwon.me/posts/toefl-recommendation-v2-migration/",
    description: "학습 서버와 콘텐츠 서버를 연동하고 추천 데이터 모델을 개편했습니다. 과거 리포트를 유지하면서 신규 추천의 필수 값을 검증하도록 설계했습니다.",
  },
  writing: [
    {
      label: "트랜잭션을 나눴더니 이벤트는 데이터를 잃었다",
      href: "https://blog.youngwon.me/posts/transaction-boundaries-and-events/",
      description: "트랜잭션 경계를 바꿀 때 이벤트가 보장하는 완료 상태와 데이터 가시성까지 다시 살펴본 과정입니다.",
    },
    {
      label: "멱등성만으로는 학습 기록을 지킬 수 없다",
      href: "https://blog.youngwon.me/posts/api-idempotency-boundaries/",
      description: "중복 요청과 실제 재학습을 구분하기 위해 학습 시도의 식별자와 상태 전이를 설계합니다.",
    },
    {
      label: "실시간 랭킹은 정말 실시간이어야 할까",
      href: "https://blog.youngwon.me/posts/realtime-ranking-with-snapshot/",
      description: "스냅샷 기반 랭킹에서 정확성, 조회 비용, 사용자가 보는 일관성 사이의 선택을 살펴봅니다.",
    },
  ],
  projects: [
    {
      title: "개인 서비스 운영 플랫폼",
      description: "OCI의 k3s 런타임과 홈 노드의 Argo CD를 구성하고, GitOps로 배포와 운영 설정을 관리합니다.",
      technologies: ["OCI", "k3s", "Argo CD", "Terraform"],
      links: [{ label: "인프라 구성 저장소", href: "https://github.com/yw7148/server" }],
    },
  ],
} satisfies PortfolioData;
