import { Card, CardBody, Button } from "@heroui/react";
import React from "react";
import { YouthCardProps } from "../models";
import { formatPerthDateTime } from "../utils/date";

const YouthCard: React.FC<YouthCardProps> = ({
  youth,
  onSignIn,
  onSignOut,
  onRemove,
}) => {

  const latestTime =
    youth.lastSignedIn && youth.lastSignedOut
      ? new Date(youth.lastSignedIn) > new Date(youth.lastSignedOut)
        ? youth.lastSignedIn
        : youth.lastSignedOut
      : youth.lastSignedIn || youth.lastSignedOut;

  return (
    <Card className="bg-gray-800 text-white">
      <CardBody className="flex flex-row flex-wrap gap-2 justify-between items-center p-4">

        {/* LEFT SIDE */}
        <div className="flex flex-row items-center">

          <div className="flex flex-col mr-4">
            <p className="font-semibold">
              {youth.firstName} {youth.lastName}
            </p>

            {latestTime ? (
              <p
                className={`text-sm ${
                  youth.signedIn ? "text-green-400" : "text-red-400"
                }`}
              >
                {youth.signedIn ? "Last Signed In:" : "Last Signed Out:"}{" "}
                {formatPerthDateTime(latestTime)}
              </p>
            ) : (
              <p className="text-gray-400 text-sm">Never</p>
            )}
          </div>
        </div>

        {/* RIGHT SIDE */}
        <div className="flex flex-row items-center gap-2">
          {onRemove ? (
            <Button
              color="danger"
              variant="flat"
              className="bg-rose-950/50 text-rose-200"
              aria-label={`Remove ${youth.firstName} ${youth.lastName}`}
              onPress={() => onRemove(youth)}
            >
              Remove child
            </Button>
          ) : youth.signedIn ? (
            <Button
              color="danger"
              className="min-w-[100px]"
              onPress={() => onSignOut(youth)}
            >
              Sign Out
            </Button>
          ) : (
            <Button
              color="success"
              className="min-w-[100px]"
              onPress={() => onSignIn(youth)}
            >
              Sign In
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
};

export default YouthCard;
