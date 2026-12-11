// AI Office config. Edit this to rename departments or change their colors.
// Department ids must match the DEPTS list in log.js.
//
// x, y are the department's position on the office floor (world units).
// The Brain sits in the middle at 0, 0.

window.OFFICE_CONFIG = {
  title: "AI Office",
  runsOn: "Muse Code",

  departments: [
    // top row
    { id: "research",    name: "Research",    color: "#e06c6c", x: -14.7, y: -1.6,  floor: "#3a2428", use: "Finding facts, sources and ideas" },
    { id: "content",     name: "Content",     color: "#5fd3a5", x: -8.1,  y: -8.1,  floor: "#1f3a33", use: "Writing copy, posts and docs" },
    { id: "design",      name: "Design",      color: "#5fb0f0", x: -1.6,  y: -14.7, floor: "#1f2f40", use: "Visuals, layouts and UI" },
    // bottom row
    { id: "engineering", name: "Engineering", color: "#c8b35a", x: 1.6,   y: 14.7,  floor: "#36321e", use: "Building and coding" },
    { id: "review",      name: "Review",      color: "#a88bf0", x: 8.1,   y: 8.1,   floor: "#2a2540", use: "Checking, testing, fact-checking" },
    { id: "delivery",    name: "Delivery",    color: "#7f8cf5", x: 14.7,  y: 1.6,   floor: "#232848", use: "Publishing, deploying, shipping" }
  ]
};
