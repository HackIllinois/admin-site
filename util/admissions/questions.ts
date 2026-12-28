// Match the registration form, including the hardware prompt on earlier submissions.
export const applicationQuestions = [
    {
        key: "application1",
        title: "Tell us about a project you have enjoyed working on, technical or non-technical.",
    },
    {
        key: "application2",
        title: "Pick a product you like: what's one thing you'd change to make it better and why?",
    },
    {
        key: "application3",
        title: "Why are you interested in attending hackathons, and what do you hope to gain out of HackIllinois?",
    },
    {
        key: "applicationOptional",
        title: "If you feel as though an essential aspect of your experience/background has not been included in your application, please use this space to elaborate on it. Your application will not be negatively impacted if you choose not to answer this question.",
    },
    {
        key: "hardwareInterest",
        title: "What kind of hardware would you like to see at the event?",
    },
    {
        key: "firstHackathonReason",
        title: "Why would you like to participate in HackIllinois as your first hackathon?",
    },
    {
        key: "eventSuggestions",
        title: "What new activities, entertainment, workshops, or other additions would you like to see at future events? We welcome any suggestions that could help improve your experience.",
    },
] as const
