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

export const portfolioEn = {
  name: "Youngwon Kim",
  initials: "YK",
  url: "https://youngwon.me",
  location: "Seoul, South Korea",
  locationLink: "https://www.google.com/maps/place/Seoul",
  description:
    "Kotlin/Spring backend engineer who defines problems and establishes design criteria to solve them.",
  summary:
    "I build backends with Kotlin and Spring. I design how data flows between systems, define what each system owns, and verify that existing users can keep using the service after changes roll out.",
  avatarUrl: "https://assets.youngwon.me/portfolio/youngwon.634abc7de15685835b60d0499e7ca9121018e71cfcef003f876e791da4ec2c58.png",
  labels: {
    about: "About",
    experience: "Experience",
    strength: "Strength",
    cases: "Featured case study",
    role: "My role",
    problem: "Problem and constraints",
    decision: "Decision and trade-offs",
    outcome: "Results and verification",
    writing: "Engineering questions and solutions",
    writingDescription: "Focused explorations of design choices and their limits, alongside the broader project cases.",
    blog: "Read more on the blog",
    projects: "Public projects I operate",
    projectsDescription: "Infrastructure I configure and operate, with public artifacts to explore.",
    skills: "Core Stack",
    contact: "Contact",
    contactTitle: "Build with systems that hold up",
    contactDescription:
      "Get in touch to discuss the requirements, constraints, and design decisions behind your next service.",
    localeToggle: "Korean",
  },
  navbar: [
    { href: "/", icon: HomeIcon, label: "Home" },
    { href: "/#projects", icon: BriefcaseBusinessIcon, label: "Projects" },
    { href: "/#writing", icon: BookOpenIcon, label: "Writing" },
    { href: "/#contact", icon: MailIcon, label: "Contact" },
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
      role: "Backend Engineer",
      period: "Jan 2025 – Present",
      description: "Built the backend for learning and recommendations with data and frontend engineers for the Santa TOEFL launch. Also designed payment and authentication flows.",
      strength: "I define what each service owns and verify that existing users can still study and pay after a rollout.",
    },
    {
      company: "CJ CheilJedang",
      role: "IT Development Researcher",
      period: "Jan 2022 – Dec 2024",
      description: "Worked across UI development, APIs, and deployment. Built an analytics platform for the AI and data science team and worked with product planners and users to rebuild a legacy service.",
      strength: "I design queries around how data is used. Elasticsearch indexing cut substring search latency from about 20 seconds to 0.7 seconds.",
    },
    {
      company: "SolidIT",
      role: "Backend & 3D Graphics Engineer (part-time)",
      period: "Dec 2020 – Dec 2021",
      description: "Worked with a frontend engineer on a credential management tool, building its Spring Boot API and AWS production environment.",
      strength: "I set up automated deployments and error monitoring early so a new service is ready to operate from launch.",
    },
  ],
  featuredCase: {
    id: "payment-migration",
    title: "Payment data migration",
    context: "Socra AI · Santa",
    role: "Analyzed legacy payment data, chose identifiers, ran and tracked the migration, and updated the service’s payment integration.",
    problem: "Legacy records lacked the information needed to identify some orders in the new system. Renewals, cancellations, and refunds still had to resolve to the original orders after migration.",
    decision: "Defined separate identifiers for subscriptions and individual payments. Tracked data migration and service updates separately, and preserved existing users’ access during the cutover.",
    outcome: "Reconciled totals across both servers and tracked renewal events. Resolved 19 subscriptions with uncertain identifiers when they next renewed.",
    technologies: ["Kotlin", "Spring Boot", "Python", "Data Migration"],
    article: {
      label: "Read the payment migration article (Korean)",
      href: "https://blog.youngwon.me/posts/payment-migration/",
    },
  },
  relatedCase: {
    id: "recommendation-v2",
    label: "TOEFL study recommendation redesign",
    href: "https://blog.youngwon.me/posts/toefl-recommendation-v2-migration/",
    description: "Integrated the learning and content servers and redesigned the recommendation data model to keep past reports available and validate required fields in new recommendations.",
  },
  writing: [
    {
      label: "When splitting a transaction changes what an event can see",
      href: "https://blog.youngwon.me/posts/transaction-boundaries-and-events/",
      description: "Revisiting the completed state an event represents and data visibility after changing transaction boundaries. Written in Korean.",
    },
    {
      label: "Idempotency alone cannot protect learning history",
      href: "https://blog.youngwon.me/posts/api-idempotency-boundaries/",
      description: "Giving learning attempts an identity and state transitions to distinguish duplicate requests from genuine retakes. Written in Korean.",
    },
    {
      label: "Does a real-time leaderboard need to be fully real-time?",
      href: "https://blog.youngwon.me/posts/realtime-ranking-with-snapshot/",
      description: "Exploring accuracy, query cost, and a consistent user experience with snapshot-based rankings. Written in Korean.",
    },
  ],
  projects: [
    {
      title: "Personal service platform",
      description: "Operates an OCI k3s runtime and a home-node Argo CD management cluster, with deployment and configuration managed through GitOps.",
      technologies: ["OCI", "k3s", "Argo CD", "Terraform"],
      links: [{ label: "Infrastructure repository", href: "https://github.com/yw7148/server" }],
    },
  ],
} satisfies PortfolioData;
