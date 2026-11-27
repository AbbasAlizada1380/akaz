import { useState, useEffect } from "react";
import StockIncomManager from "./StockIncomeManager";
import ExistingStock from "./StockExistManager";
import SellManager from "./sales/SellManager";
import ReturnManager from "./ReturnManager";
import StockDamageManager from "./StockDamageManager";
import { useUserDepartments } from "../../../utils/useUserDepartment";
import { useSelector, useDispatch } from "react-redux";

const Stock = () => {
  const { currentUser } = useSelector((state) => state.user);
  const [activeTab, setActiveTab] = useState("outgoing");
  const departments = useUserDepartments();

  // Check if user has admin role
  const isAdmin = currentUser?.role === "admin";

  // Reset active tab if current tab becomes inaccessible (e.g., incoming tab hidden for non-admin)
  useEffect(() => {
    if (!isAdmin && activeTab === "incoming") {
      setActiveTab("outgoing");
    }
  }, [isAdmin, activeTab]);

  return (
    <div className="bg-gradient-to-br from-gray-50 to-blue-50 p-4 md:p-6">
      <div className="bg-white rounded-2xl shadow-xl overflow-hidden border border-gray-100">
        {/* Header Section */}
        <div className="bg-primary p-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-xl">
                <svg
                  className="w-8 h-8 text-black"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                  ></path>
                </svg>
              </div>
              <div>
                <h1 className="text-2xl md:text-3xl font-bold text-black">
                  Stock Management
                </h1>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-6 pb-2">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Outgoing Products Tab */}
            <button
              className={`group flex-1 sm:flex-none flex items-center justify-center gap-3 px-5 py-3.5 rounded-xl font-medium transition-all duration-300 relative ${
                activeTab === "outgoing"
                  ? "text-white bg-primary text-black shadow-lg shadow-primary/20"
                  : "text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200"
              }`}
              onClick={() => setActiveTab("outgoing")}
            >
              <div
                className={`p-2 rounded-lg ${
                  activeTab === "outgoing" ? "bg-white/20" : "bg-primary/10"
                }`}
              >
                <svg
                  className={`w-5 h-5 ${
                    activeTab === "outgoing" ? "text-black" : "text-primary"
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M5 10l7-7m0 0l7 7m-7-7v18"
                  ></path>
                </svg>
              </div>
              <span className="text-sm md:text-base">Outgoing Products</span>
              {activeTab === "outgoing" && (
                <div className="absolute -bottom-1 left-0 right-0 h-1 bg-primary rounded-t-lg"></div>
              )}
            </button>

            {/* Incoming Products Tab - Admin Only */}
            {isAdmin && (
              <button
                className={`group flex-1 sm:flex-none flex items-center justify-center gap-3 px-5 py-3.5 rounded-xl font-medium transition-all duration-300 relative ${
                  activeTab === "incoming"
                    ? "text-white bg-primary text-black shadow-lg shadow-primary/20"
                    : "text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200"
                }`}
                onClick={() => setActiveTab("incoming")}
              >
                <div
                  className={`p-2 rounded-lg ${
                    activeTab === "incoming" ? "bg-white/20" : "bg-primary/10"
                  }`}
                >
                  <svg
                    className={`w-5 h-5 ${
                      activeTab === "incoming" ? "text-black" : "text-primary"
                    }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M19 14l-7 7m0 0l-7-7m7 7V3"
                    ></path>
                  </svg>
                </div>
                <span className="text-sm md:text-base">Incoming Products</span>
                {activeTab === "incoming" && (
                  <div className="absolute -bottom-1 left-0 right-0 h-1 bg-primary rounded-t-lg"></div>
                )}
              </button>
            )}

            {/* Existing Stock Tab */}
            <button
              className={`group flex-1 sm:flex-none flex items-center justify-center gap-3 px-5 py-3.5 rounded-xl font-medium transition-all duration-300 relative ${
                activeTab === "existed"
                  ? "text-white bg-primary text-black shadow-lg shadow-primary/20"
                  : "text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200"
              }`}
              onClick={() => setActiveTab("existed")}
            >
              <div
                className={`p-2 rounded-lg ${
                  activeTab === "existed" ? "bg-white/20" : "bg-primary/10"
                }`}
              >
                <svg
                  className={`w-5 h-5 ${
                    activeTab === "existed" ? "text-black" : "text-primary"
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  ></path>
                </svg>
              </div>
              <span className="text-sm md:text-base">Existing Stock</span>
              {activeTab === "existed" && (
                <div className="absolute -bottom-1 left-0 right-0 h-1 bg-primary rounded-t-lg"></div>
              )}
            </button>
            {/* Damaged Products Tab */}
            <button
              className={`group flex-1 sm:flex-none flex items-center justify-center gap-3 px-5 py-3.5 rounded-xl font-medium transition-all duration-300 relative ${
                activeTab === "damaged"
                  ? "text-white bg-primary text-black shadow-lg shadow-primary/20"
                  : "text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200"
              }`}
              onClick={() => setActiveTab("damaged")}
            >
              <div
                className={`p-2 rounded-lg ${
                  activeTab === "damaged" ? "bg-white/20" : "bg-primary/10"
                }`}
              >
                <svg
                  className={`w-5 h-5 ${
                    activeTab === "damaged" ? "text-black" : "text-primary"
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  ></path>
                </svg>
              </div>
              <span className="text-sm md:text-base">Damaged Products</span>
              {activeTab === "damaged" && (
                <div className="absolute -bottom-1 left-0 right-0 h-1 bg-primary rounded-t-lg"></div>
              )}
            </button>
          </div>

          {/* Tab Indicator Line */}
          <div className="mt-4 h-px bg-gradient-to-r from-transparent via-gray-200 to-transparent"></div>
        </div>

        {/* Active Tab Content with Smooth Transition */}
        <div className="">
          <div className="transition-all duration-500 ease-in-out">
            {/* Incoming content - only shown if admin (matching the button visibility) */}
            {activeTab === "incoming" && isAdmin && (
              <div className="animate-fadeIn">
                <StockIncomManager />
              </div>
            )}
            {activeTab === "outgoing" && (
              <div className="animate-fadeIn">
                <SellManager />
              </div>
            )}
            {activeTab === "returnManager" && (
              <div className="animate-fadeIn">
                <ReturnManager />
              </div>
            )}
            {activeTab === "existed" && (
              <div className="animate-fadeIn">
                <ExistingStock />
              </div>
            )}
            {activeTab === "damaged" && (
              <div className="animate-fadeIn">
                <StockDamageManager />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Stock;